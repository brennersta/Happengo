using Happengo.Api.Attendance;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Media;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events;

public sealed record UpdateEventSettingsRequest(bool PhotosEnabled, bool CommentsEnabled);

internal static class EventSettings
{
    public static void Map(RouteGroupBuilder group)
    {
        group.MapPut("/events/{eventId:guid}/settings", Update)
            .WithName("UpdateEventSettings").WithTags("Events").RequireRateLimiting(RateLimitPolicies.Writes);
    }

    private static async Task<Results<Ok<EventResponse>, ProblemHttpResult>> Update(
        Guid eventId, UpdateEventSettingsRequest request, ViewerContext viewer, HappengoDbContext db,
        IEventPhotoStorage storage, ILoggerFactory loggerFactory, IClock clock, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid ownerId) return Problems.Unauthorized("A signed-in event owner is required.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await EventAccess.LockForUpdateAsync(db, eventId, ct);
        var row = await db.Events.SingleOrDefaultAsync(item => item.Id == eventId && item.OwnerId == ownerId, ct);
        if (row is null) return Problems.NotFoundEvent();
        if (row.CancelledAt is not null) return Problems.EventConflict("A cancelled event cannot be changed.");

        var now = clock.GetCurrentInstant();
        row.PhotosEnabled = request.PhotosEnabled;
        row.CommentsEnabled = request.CommentsEnabled;
        row.UpdatedAt = now;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        var counts = await AttendanceAccess.AttendingCountsAsync(db, [eventId], ct);
        return TypedResults.Ok((await new[] { row }.ToResponsesAsync(db, ownerId, now, counts, storage, loggerFactory, ct))[0]);
    }
}
