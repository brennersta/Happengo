using Happengo.Api.Attendance;
using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events.Views;

internal static class EventPopularity
{
    // One point per attendee plus one point per distinct viewer in the last seven days.
    internal static IOrderedQueryable<Event> Order(IQueryable<Event> events, HappengoDbContext db, Instant now)
    {
        var cutoff = now - Duration.FromDays(7);
        var attending = AttendanceAccess.AttendingEventIds(db);
        var recentViews = db.Set<EventView>().Where(view => view.CreatedAt >= cutoff);
        return events.OrderByDescending(row => attending.Count(id => id == row.Id)
                + recentViews.Where(view => view.EventId == row.Id)
                    .Select(view => view.ViewerKey).Distinct().Count())
            .ThenBy(row => row.StartAt).ThenBy(row => row.Id);
    }

    internal static Task<Dictionary<Guid, ViewTotals>> TotalsAsync(HappengoDbContext db, Guid[] ids, CancellationToken ct) =>
        ids.Length == 0 ? Task.FromResult(new Dictionary<Guid, ViewTotals>())
            : db.Set<EventView>().Where(row => ids.Contains(row.EventId)).GroupBy(row => row.EventId)
                .Select(rows => new
                {
                    Id = rows.Key,
                    Counts = new ViewTotals(rows.Count(row => row.Kind == EventView.Preview), rows.Count(row => row.Kind == EventView.Page)),
                })
                .ToDictionaryAsync(row => row.Id, row => row.Counts, ct);
}

internal readonly record struct ViewTotals(int Preview, int Page);
