using Happengo.Api.Attendance;
using Happengo.Api.Events;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Interest;

public sealed record SetInterestRequest(string? ShareToken);

internal static class InterestRoutes
{
    public static void Map(RouteGroupBuilder group)
    {
        Configure(group.MapPut("/events/{eventId:guid}/interest", Mark), "MarkEventInterest", "Mark interest in a visible event.");
        Configure(group.MapDelete("/events/{eventId:guid}/interest", Unmark), "UnmarkEventInterest", "Remove interest from a visible event.");
    }

    private static void Configure(RouteHandlerBuilder route, string name, string summary) =>
        route.AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName(name)
            .WithTags("Events")
            .WithSummary(summary)
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

    private static Task<IResult> Mark(
        Guid eventId, string? shareToken, [FromBody] SetInterestRequest? request,
        HappengoDbContext db, ViewerContext viewerContext, IClock clock, CancellationToken ct) =>
        SetAsync(eventId, request?.ShareToken ?? shareToken, true, db, viewerContext.Viewer, clock, ct);

    private static Task<IResult> Unmark(
        Guid eventId, string? shareToken, HappengoDbContext db,
        ViewerContext viewerContext, IClock clock, CancellationToken ct) =>
        SetAsync(eventId, shareToken, false, db, viewerContext.Viewer, clock, ct);

    private static async Task<IResult> SetAsync(
        Guid eventId, string? shareToken, bool marked, HappengoDbContext db, Viewer viewer,
        IClock clock, CancellationToken ct)
    {
        if (viewer.UserId is not Guid userId)
        {
            return Problems.Unauthorized("A valid user identity is required to change event interest.");
        }

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await EventAccess.LockForUpdateAsync(db, eventId, ct);
        var now = clock.GetCurrentInstant();
        var item = await EventAccess.FindReadableAsync(db, eventId, viewer, now, shareToken, ct);
        if (item is null)
        {
            return Problems.NotFoundEvent();
        }

        if (item.OwnerId is null) return Problems.EventConflict("Imported events are for display only.");

        if (item.EndAt <= now || item.CancelledAt is not null)
        {
            return Problems.EventConflict("Interest cannot be changed for an ended or cancelled event.");
        }

        if (item.OwnerId == userId ||
            await AttendanceAccess.GetStatusAsync(db, eventId, userId, ct) == AttendanceStatus.Attending)
        {
            return Problems.EventConflict("Attendees cannot mark interest in the same event.");
        }

        if (!marked)
        {
            await InterestAccess.RemoveAsync(db, eventId, userId, ct);
        }
        else if (!await db.EventInterests.AnyAsync(row => row.EventId == eventId && row.UserId == userId, ct))
        {
            db.EventInterests.Add(new EventInterest
            {
                Id = Guid.CreateVersion7(),
                EventId = eventId,
                UserId = userId,
                CreatedAt = now,
            });
        }

        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }
}
