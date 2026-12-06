using Happengo.Api.Attendance;
using Happengo.Api.Events.Views;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Interest;
using Microsoft.EntityFrameworkCore;

namespace Happengo.Api.Events;

public sealed record ImportedEventCoverage(string Source, string? Organiser, int Events, int PreviewOpens, int PageViews, int Attendances, int Interests);

public static class ImportedEventStatistics
{
    public static async Task<IReadOnlyList<ImportedEventCoverage>> ReadAsync(HappengoDbContext db, CancellationToken ct)
    {
        var views = db.Set<EventView>();
        var attending = AttendanceAccess.AttendingEventIds(db);
        var interested = InterestAccess.InterestedEventIds(db);
        var events = await db.Events
            .Where(item => item.Imported && item.PublishState == "published" && item.SourceName != null)
            .Select(item => new
            {
                Source = item.SourceName!,
                Organiser = item.OrganiserName,
                PreviewOpens = views.Count(view => view.EventId == item.Id && view.Kind == EventView.Preview),
                PageViews = views.Count(view => view.EventId == item.Id && view.Kind == EventView.Page),
                Attendances = attending.Count(eventId => eventId == item.Id),
                Interests = interested.Count(eventId => eventId == item.Id),
            })
            .ToArrayAsync(ct);

        return events.GroupBy(item => (item.Source, item.Organiser))
            .Select(group => new ImportedEventCoverage(group.Key.Source, group.Key.Organiser, group.Count(),
                group.Sum(item => item.PreviewOpens), group.Sum(item => item.PageViews),
                group.Sum(item => item.Attendances), group.Sum(item => item.Interests)))
            .OrderBy(item => item.Source, StringComparer.OrdinalIgnoreCase)
            .ThenBy(item => item.Organiser, StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }
}
