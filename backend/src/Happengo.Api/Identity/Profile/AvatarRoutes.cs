using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Media;
using Happengo.Api.Moderation;
using Happengo.Api.Reports;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Identity.Profile;

public sealed record RemoveAvatarRequest(string? Reason, bool ResolveReports = true);

internal static class AvatarRoutes
{
    internal static void Map(RouteGroupBuilder group)
    {
        group.MapPut("/me/avatar", Upload)
            .AllowAnonymous().DisableAntiforgery().RequireRateLimiting(RateLimitPolicies.Uploads)
            .WithName("UploadCurrentUserAvatar").WithTags("Profile").Produces(204)
            .ProducesProblem(400).ProducesProblem(401).ProducesProblem(403).ProducesProblem(503);
        group.MapDelete("/me/avatar", RemoveOwn)
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicies.Uploads)
            .WithName("DeleteCurrentUserAvatar").WithTags("Profile").Produces(204).ProducesProblem(401);
        group.MapPost("/moderation/users/{id:guid}/remove-avatar", RemoveByModerator)
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName("ModerateRemoveUserAvatar").WithTags("Moderation").Produces<ModerationActionResponse>()
            .ProducesProblem(400).ProducesProblem(401).ProducesProblem(404);
    }

    private static async Task<IResult> Upload(HttpContext http, ViewerContext viewer, HappengoDbContext db,
        IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid id) return Problems.Unauthorized("Sign in to upload a profile photo.");
        var (full, thumb, error) = await AvatarStorage.UploadAsync(http, id, storage, loggerFactory, ct);
        if (error is not null) return error;
        if (full is null || thumb is null) return Problems.InvalidProfile("Choose a supported image.");

        string? oldFull;
        string? oldThumb;
        try
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var user = await LockUserAsync(db, id, ct);
            if (user is null)
            {
                await AvatarStorage.DeleteAsync(storage, full, thumb, loggerFactory);
                return Problems.NotFoundProfile();
            }

            var now = clock.GetCurrentInstant();
            if (!user.IsModerator && user.SuspendedAt is not null && (user.SuspendedUntil is null || user.SuspendedUntil > now))
            {
                await AvatarStorage.DeleteAsync(storage, full, thumb, loggerFactory);
                return Problems.AccountSuspended(user.SuspendedUntil?.ToDateTimeOffset());
            }
            (oldFull, oldThumb) = (user.AvatarBlobName, user.AvatarThumbBlobName);
            (user.AvatarBlobName, user.AvatarThumbBlobName, user.AvatarUpdatedAt) = (full, thumb, now);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch
        {
            await AvatarStorage.DeleteAsync(storage, full, thumb, loggerFactory);
            throw;
        }

        await AvatarStorage.DeleteAsync(storage, oldFull, oldThumb, loggerFactory);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> RemoveOwn(ViewerContext viewer, HappengoDbContext db, IClock clock,
        IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid id) return Problems.Unauthorized("Sign in to remove a profile photo.");
        return await Remove(id, id, null, false, db, clock, storage, loggerFactory, ct);
    }

    private static async Task<IResult> RemoveByModerator(Guid id, RemoveAvatarRequest request, ViewerContext viewer,
        HappengoDbContext db, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid moderator) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await UserDirectory.IsModeratorAsync(db, moderator, ct)) return Problems.NotFoundModeration();
        if (request.Reason?.Trim() is not { Length: > 0 and <= 500 } reason)
            return Problems.InvalidModerationAction("A reason of 1 to 500 characters is required.");
        return await Remove(id, moderator, reason, request.ResolveReports, db, clock, storage, loggerFactory, ct);
    }

    private static async Task<IResult> Remove(Guid id, Guid actor, string? reason, bool resolveReports, HappengoDbContext db,
        IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (reason is not null) await ReportAccess.LockTargetAsync(db, ReportTargetType.User, id, ct);
        var user = await LockUserAsync(db, id, ct);
        if (user is null) return reason is null ? Problems.NotFoundProfile() : Problems.NotFoundModeration();
        var (oldFull, oldThumb) = (user.AvatarBlobName, user.AvatarThumbBlobName);
        (user.AvatarBlobName, user.AvatarThumbBlobName, user.AvatarUpdatedAt) = (null, null, null);
        var now = clock.GetCurrentInstant();
        const string action = "remove_avatar";
        if (reason is not null)
        {
            if (resolveReports) await ReportAccess.ResolveAsync(db, ReportTargetType.User, id, actor, "actioned", now, ct);
            ModerationAudit.Record(db, actor, "user", id, action, reason, now);
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        await AvatarStorage.DeleteAsync(storage, oldFull, oldThumb, loggerFactory);
        return reason is null ? TypedResults.NoContent()
            : TypedResults.Ok(new ModerationActionResponse(ReportTargetType.User, id, action, reason, now.ToDateTimeOffset()));
    }

    private static async Task<User?> LockUserAsync(HappengoDbContext db, Guid id, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM users WHERE id = {id} FOR UPDATE", ct);
        return await db.Users.SingleOrDefaultAsync(row => row.Id == id, ct);
    }
}
