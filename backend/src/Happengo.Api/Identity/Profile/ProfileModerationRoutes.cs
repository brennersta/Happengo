using Happengo.Api.Identity.VerificationRequests;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Moderation;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Identity.Profile;

public sealed record VerifyProfileRequest(string? Type, string? Label, string? Reason);

internal static class ProfileModerationRoutes
{
    internal static void Map(RouteGroupBuilder group)
    {
        group.MapPost("/moderation/users/{id:guid}/verify", Verify)
            .AllowAnonymous().WithName("VerifyUserProfile").WithTags("Moderation")
            .RequireRateLimiting(RateLimitPolicies.Writes);
        group.MapPost("/moderation/users/{id:guid}/unverify", Unverify)
            .AllowAnonymous().WithName("UnverifyUserProfile").WithTags("Moderation")
            .RequireRateLimiting(RateLimitPolicies.Writes);
        group.MapPost("/moderation/users/{id:guid}/clear-profile", Clear)
            .AllowAnonymous().WithName("ClearUserProfile").WithTags("Moderation")
            .RequireRateLimiting(RateLimitPolicies.Writes);
    }

    private static Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> Verify(Guid id, VerifyProfileRequest request,
        HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct) =>
        Change(id, request.Reason, "verify_user", request, db, viewer, clock, ct);

    private static Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> Unverify(Guid id, ModerationActionRequest request,
        HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct) =>
        Change(id, request.Reason, "unverify_user", null, db, viewer, clock, ct);

    private static Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> Clear(Guid id, ModerationActionRequest request,
        HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct) =>
        Change(id, request.Reason, "clear_profile", null, db, viewer, clock, ct);

    private static async Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> Change(Guid id, string? inputReason,
        string action, VerifyProfileRequest? verification, HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid moderator) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await UserDirectory.IsModeratorAsync(db, moderator, ct)) return Problems.NotFoundModeration();
        if (inputReason?.Trim() is not { Length: > 0 and <= 500 } reason)
            return Problems.InvalidModerationAction("A reason of 1 to 500 characters is required.");
        var label = verification?.Label?.Trim();
        if (verification is not null && (!VerificationRules.IsType(verification.Type) || !VerificationRules.IsLabel(label)))
        {
            return Problems.InvalidModerationAction("Select a verification type and enter a label of 2 to 40 characters without URLs.");
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM users WHERE id = {id} FOR UPDATE", ct);
        var user = await db.Users.SingleOrDefaultAsync(row => row.Id == id, ct);
        if (user is null) return Problems.NotFoundModeration();
        var now = clock.GetCurrentInstant();

        if (verification is not null)
        {
            if (moderator == id || (user.SuspendedAt is not null && (user.SuspendedUntil is null || user.SuspendedUntil > now)))
                return Problems.ModerationConflict("The user cannot be verified.");
            action = user.VerificationType is null ? "verify_user" : "update_verification";
            user.VerificationType = verification.Type;
            user.VerificationLabel = label;
            user.VerifiedAt = now;
            user.VerifiedBy = moderator;
            var pending = await db.Set<VerificationRequest>().SingleOrDefaultAsync(row => row.UserId == id && row.Status == "pending", ct);
            pending?.Decide("approved", moderator, "Verified directly", now);
            reason = string.Concat($"{verification.Type}: {label}. {reason}".EnumerateRunes().Take(500).Select(rune => rune.ToString()));
        }
        else if (action == "unverify_user")
        {
            if (user.VerificationType is null) return Problems.ModerationConflict("The user is not verified.");
            user.VerificationType = null;
            user.VerificationLabel = null;
            user.VerifiedAt = null;
            user.VerifiedBy = null;
        }
        else
        {
            user.Bio = null;
            user.Category = null;
            user.WebsiteUrl = null;
            user.LinksJson = null;
            user.PublicAddress = null;
        }

        ModerationAudit.Record(db, moderator, "user", id, action, reason, now);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return TypedResults.Ok(new ModerationActionResponse(Reports.ReportTargetType.User, id, action, reason, now.ToDateTimeOffset()));
    }
}
