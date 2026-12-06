using Happengo.Api.Attendance;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Interest;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events.Views;

internal static class EventPopularity
{
    internal static IQueryable<Event> Order(IQueryable<Event> events, HappengoDbContext db, Instant now)
    {
        var cutoff = now - Duration.FromDays(7);
        var viewerScores = db.Set<EventView>()
            .Where(view => view.CreatedAt >= cutoff)
            .Select(view => new { view.EventId, view.ViewerKey })
            .Distinct()
            .GroupBy(view => view.EventId)
            .Select(group => new
            {
                EventId = group.Key,
                Score = group.Count(view => view.ViewerKey.StartsWith("u:"))
                    + Math.Min(10, group.Count(view => view.ViewerKey.StartsWith("a:"))),
            });
        var attendanceScores = AttendanceAccess.AttendingEventIds(db)
            .GroupBy(id => id)
            .Select(group => new { EventId = group.Key, Score = group.Count() * 3 });
        var interestScores = InterestAccess.InterestedEventIds(db).GroupBy(id => id)
            .Select(group => new { EventId = group.Key, Score = group.Count() * 2 });
        var scores = viewerScores.Concat(attendanceScores).Concat(interestScores).GroupBy(score => score.EventId)
            .Select(group => new { EventId = group.Key, Score = group.Sum(score => score.Score) });
        return from row in events
               join score in scores on row.Id equals score.EventId into eventScores
               from score in eventScores.DefaultIfEmpty()
               orderby ((int?)score.Score ?? 0) descending, row.StartAt, row.Id
               select row;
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
