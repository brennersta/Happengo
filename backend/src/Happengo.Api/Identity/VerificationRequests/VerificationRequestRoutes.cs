using Happengo.Api.Identity.Profile;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Media;
using Happengo.Api.Moderation;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Identity.VerificationRequests;

internal sealed record SubmitVerificationRequest(string? Type, string? Label, string? ProofUrl, string? Message);
internal sealed record ApproveVerificationRequest(string? Reason, string? Type = null, string? Label = null);
internal sealed record RequesterVerificationResponse(Guid Id, string Type, string Label, string Message, string Status,
    DateTimeOffset CreatedAt, DateTimeOffset? DecidedAt, string? DecisionReason);
internal sealed record ModeratorVerificationResponse(Guid Id, Guid UserId, string? DisplayName, string? AvatarUrl,
    VerificationBadge? Verification, string Type, string Label, string Message, string ProofUrl, string Status,
    DateTimeOffset CreatedAt, DateTimeOffset? DecidedAt, Guid? DecidedBy, string? DecisionReason);

internal static class VerificationRequestRoutes
{
    private static readonly Duration Cooldown = Duration.FromHours(48);
    private static readonly Duration RequestWindow = Duration.FromHours(24);
    private const int RequestCap = 3;

    internal static void Map(RouteGroupBuilder group)
    {
        group.MapPost("/me/verification-requests", Submit).AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Writes).WithName("CreateVerificationRequest").WithTags("Profile")
            .ProducesProblem(400).ProducesProblem(401).ProducesProblem(403).ProducesProblem(409).ProducesProblem(429);
        group.MapGet("/me/verification-requests/latest", Latest).AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Auth).WithName("GetLatestVerificationRequest").WithTags("Profile")
            .ProducesProblem(401);
        group.MapGet("/moderation/verification-requests", List).AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.AdminReads).WithName("ListVerificationRequests").WithTags("Moderation")
            .ProducesProblem(400).ProducesProblem(404);
        group.MapPost("/moderation/verification-requests/{id:guid}/approve", Approve).AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Writes).WithName("ApproveVerificationRequest").WithTags("Moderation")
            .ProducesProblem(400).ProducesProblem(404).ProducesProblem(409);
        group.MapPost("/moderation/verification-requests/{id:guid}/reject", Reject).AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Writes).WithName("RejectVerificationRequest").WithTags("Moderation")
            .ProducesProblem(400).ProducesProblem(404).ProducesProblem(409);
    }

    private static async Task<Results<Created<RequesterVerificationResponse>, ProblemHttpResult>> Submit(
        SubmitVerificationRequest input, HappengoDbContext db, ViewerContext viewer, IClock clock, HttpContext http, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid id) return Problems.Unauthorized("Sign in to request verification.");
        var label = input.Label?.Trim();
        var message = input.Message?.Replace("\r\n", "\n").Trim();
        if (!VerificationRules.IsType(input.Type) || !VerificationRules.IsLabel(label)
            || !ProfileInfo.TryUrl(input.ProofUrl?.Trim(), out var proof)
            || message is not { Length: > 0 and <= 500 } || message.Count(c => c == '\n') > 10
            || message.Any(c => c != '\n' && char.IsControl(c)))
            return Problems.InvalidProfile("Provide a valid type, label, HTTPS proof URL and message.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var user = await LockUserAsync(db, id, ct);
        if (user is null) return Problems.Unauthorized("Sign in to request verification.");
        var now = clock.GetCurrentInstant();
        if (AvatarAccess.IsSuspended(user, now))
            return Problems.AccountSuspended(user.SuspendedUntil?.ToDateTimeOffset());
        if (user.VerificationType is not null) return Problems.VerificationRequestConflict("already_verified");
        var requests = db.Set<VerificationRequest>().Where(row => row.UserId == id);
        if (await requests.AnyAsync(row => row.Status == "pending", ct))
            return Problems.VerificationRequestConflict("already_pending");
        var rejectedAt = await requests.Where(row => row.Status == "rejected").MaxAsync(row => row.DecidedAt, ct);
        if (rejectedAt is { } rejected && rejected + Cooldown > now)
            return Problems.VerificationRequestConflict("cooldown", (rejected + Cooldown).ToDateTimeOffset());

        var windowStart = now - RequestWindow;
        var recent = await requests.Where(row => row.CreatedAt > windowStart)
            .OrderByDescending(row => row.CreatedAt).Select(row => row.CreatedAt).Take(RequestCap).ToArrayAsync(ct);
        if (recent.Length == RequestCap)
        {
            var seconds = (int)Math.Ceiling((recent[^1] + RequestWindow - now).TotalSeconds);
            http.Response.Headers.RetryAfter = seconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return Problems.VerificationRequestRateLimited();
        }

        var request = new VerificationRequest
        {
            Id = Guid.CreateVersion7(),
            UserId = id,
            Type = input.Type!,
            RequestedLabel = label!,
            ProofUrl = proof!,
            Message = message,
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Add(request);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return TypedResults.Created("/v1/me/verification-requests/latest", ToRequester(request));
    }

    private static async Task<Results<Ok<RequesterVerificationResponse>, NoContent, ProblemHttpResult>> Latest(
        HappengoDbContext db, ViewerContext viewer, HttpContext http, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid id) return Problems.Unauthorized("Sign in to read verification requests.");
        http.Response.Headers.CacheControl = "no-store";
        var row = await db.Set<VerificationRequest>().AsNoTracking().Where(row => row.UserId == id)
            .OrderByDescending(row => row.CreatedAt).ThenByDescending(row => row.Id).FirstOrDefaultAsync(ct);
        return row is null ? TypedResults.NoContent() : TypedResults.Ok(ToRequester(row));
    }

    private static async Task<Results<Ok<ModeratorVerificationResponse[]>, ProblemHttpResult>> List(
        HappengoDbContext db, ViewerContext viewer, IEventPhotoStorage storage, ILoggerFactory loggerFactory,
        IClock clock, HttpContext http, CancellationToken ct, string status = "pending")
    {
        if (viewer.Viewer.UserId is not Guid id || !await UserDirectory.IsModeratorAsync(db, id, ct))
            return Problems.NotFoundModeration();
        if (status is not ("pending" or "approved" or "rejected")) return Problems.InvalidModerationAction("Unknown verification request status.");
        http.Response.Headers.CacheControl = "no-store";
        var query = db.Set<VerificationRequest>().AsNoTracking().Where(row => row.Status == status);
        var rows = await (status == "pending" ? query.OrderBy(row => row.CreatedAt) : query.OrderByDescending(row => row.DecidedAt))
            .ThenBy(row => row.Id).Take(50).ToArrayAsync(ct);
        var subjects = await AvatarAccess.ForUsersAsync(db, rows.Select(row => row.UserId).Distinct().ToArray(),
            id, clock.GetCurrentInstant(), storage, loggerFactory.CreateLogger("Happengo.Api.Identity"), ct);
        return TypedResults.Ok(rows.Select(row =>
        {
            var subject = subjects.GetValueOrDefault(row.UserId);
            return new ModeratorVerificationResponse(row.Id, row.UserId, subject?.DisplayName, subject?.AvatarUrl,
                subject?.Verification, row.Type, row.RequestedLabel, row.Message, row.ProofUrl, row.Status,
                row.CreatedAt.ToDateTimeOffset(), row.DecidedAt?.ToDateTimeOffset(), row.DecidedBy, row.DecisionReason);
        }).ToArray());
    }

    private static Task<Results<NoContent, ProblemHttpResult>> Approve(Guid id, ApproveVerificationRequest input,
        HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct) =>
        Decide(id, input.Reason, input, db, viewer, clock, ct);

    private static Task<Results<NoContent, ProblemHttpResult>> Reject(Guid id, ModerationActionRequest input,
        HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct) =>
        Decide(id, input.Reason, null, db, viewer, clock, ct);

    private static async Task<Results<NoContent, ProblemHttpResult>> Decide(Guid id, string? inputReason,
        ApproveVerificationRequest? approval, HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid moderator || !await UserDirectory.IsModeratorAsync(db, moderator, ct))
            return Problems.NotFoundModeration();
        if (inputReason?.Trim() is not { Length: > 0 and <= 500 } reason || reason.Contains('\0'))
            return Problems.InvalidModerationAction("A reason of 1 to 500 characters is required.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var userId = await db.Set<VerificationRequest>().Where(row => row.Id == id).Select(row => (Guid?)row.UserId).SingleOrDefaultAsync(ct);
        if (userId is not Guid subject || await LockUserAsync(db, subject, ct) is not { } user) return Problems.NotFoundModeration();
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM verification_requests WHERE id = {id} FOR UPDATE", ct);
        var request = await db.Set<VerificationRequest>().SingleAsync(row => row.Id == id, ct);
        if (request.Status != "pending" || subject == moderator)
            return Problems.ModerationConflict("The request cannot be decided by this moderator.");
        var now = clock.GetCurrentInstant();
        var auditReason = $"{id:D}: {reason}";
        if (approval is not null)
        {
            var type = approval.Type ?? request.Type;
            var label = approval.Label?.Trim() ?? request.RequestedLabel;
            if (!VerificationRules.IsType(type) || !VerificationRules.IsLabel(label))
                return Problems.InvalidModerationAction("Provide a valid verification type and label.");
            if (user.VerificationType is not null || AvatarAccess.IsSuspended(user, now))
                return Problems.ModerationConflict("The user cannot be verified.");
            user.VerificationType = type;
            user.VerificationLabel = label;
            user.VerifiedAt = now;
            user.VerifiedBy = moderator;
            request.Decide("approved", moderator, reason, now);
            auditReason = $"{id:D} ({type}: {label}): {reason}";
        }
        else
        {
            request.Decide("rejected", moderator, reason, now);
        }
        ModerationAudit.Record(db, moderator, "user", subject,
            approval is null ? "reject_verification_request" : "approve_verification_request",
            string.Concat(auditReason.EnumerateRunes().Take(500).Select(rune => rune.ToString())), now);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return TypedResults.NoContent();
    }

    // All request writes lock the user first, including existing direct verification.
    private static async Task<User?> LockUserAsync(HappengoDbContext db, Guid id, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM users WHERE id = {id} FOR UPDATE", ct);
        return await db.Users.SingleOrDefaultAsync(row => row.Id == id, ct);
    }

    private static RequesterVerificationResponse ToRequester(VerificationRequest row) => new(
        row.Id, row.Type, row.RequestedLabel, row.Message, row.Status, row.CreatedAt.ToDateTimeOffset(),
        row.DecidedAt?.ToDateTimeOffset(), row.Status == "rejected" ? row.DecisionReason : null);
}
