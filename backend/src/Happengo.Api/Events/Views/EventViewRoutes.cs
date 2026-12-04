using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events.Views;

internal sealed record RecordEventViewRequest(string? Kind, string? ViewerKey = null, string? ShareToken = null);

internal static class EventViewRoutes
{
    private static readonly DateTimeZone Tallinn = DateTimeZoneProviders.Tzdb["Europe/Tallinn"];

    internal static void Map(RouteGroupBuilder group) =>
        group.MapPost("/events/{id:guid}/views", Record)
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicies.Views)
            .WithName("RecordEventView").WithTags("Events")
            .Produces(204).ProducesProblem(400).ProducesProblem(404).ProducesProblem(429);

    private static async Task<IResult> Record(Guid id, RecordEventViewRequest? request, ViewerContext viewer,
        HappengoDbContext db, IClock clock, CancellationToken ct)
    {
        if (request?.Kind is not (EventView.Preview or EventView.Page))
            return Problems.InvalidEvent("Choose a supported event view kind.");
        string key;
        if (viewer.Viewer.UserId is { } userId)
        {
            key = $"u:{userId:D}";
        }
        else if (request.ViewerKey is { Length: 36 } value && Guid.TryParseExact(value, "D", out var anonymousId))
        {
            key = $"a:{anonymousId:D}";
        }
        else
        {
            return Problems.InvalidEvent("A UUID viewer key is required for anonymous views.");
        }

        var now = clock.GetCurrentInstant();
        var context = await EventAccess.FindReadableAsync(db, id, viewer.Viewer, now, request.ShareToken, ct);
        if (context is null) return Problems.NotFoundEvent();
        if (context.OwnerId is { } ownerId && viewer.Viewer.UserId == ownerId) return TypedResults.NoContent();

        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO event_views (id, event_id, kind, viewer_key, viewed_on, created_at)
            VALUES ({Guid.CreateVersion7()}, {id}, {request.Kind}, {key}, {now.InZone(Tallinn).Date}, {now})
            ON CONFLICT (event_id, kind, viewer_key, viewed_on) DO NOTHING
            """, ct);
        return TypedResults.NoContent();
    }
}
