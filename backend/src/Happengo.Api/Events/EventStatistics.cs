using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events;

public sealed record EventDayCount(string Date, int Count);
public sealed record EventTagCount(EventTag Tag, int Count);
public sealed record VisibilityStats(int Public, int Unlisted, int FriendsOnly);
public sealed record DurationBucket(string Key, int Count);
public sealed record DurationStats(IReadOnlyList<DurationBucket> Buckets, double? MedianMinutes);
public sealed record EventStats(int Total, int ActiveNow, int Cancelled, int Hidden, IReadOnlyList<EventDayCount> CreatedPerDay,
    IReadOnlyList<EventTagCount> ByTag, VisibilityStats ByVisibility, DurationStats Duration, int PhotosDisabled, int CommentsDisabled);

public static class EventStatistics
{
    private static readonly string[] BucketKeys = ["le15", "le30", "le60", "le120", "le240", "le360", "gt360"];

    public static async Task<EventStats> ReadAsync(HappengoDbContext db, Instant now, CancellationToken ct)
    {
        var metrics = await db.Events.GroupBy(_ => 1).Select(rows => new
        {
            Total = rows.Count(),
            Active = rows.Count(row => row.StartAt <= now && row.EndAt > now && row.CancelledAt == null && row.HiddenAt == null),
            Cancelled = rows.Count(row => row.CancelledAt != null),
            Hidden = rows.Count(row => row.HiddenAt != null),
            Public = rows.Count(row => row.Visibility == EventVisibility.Public),
            Unlisted = rows.Count(row => row.Visibility == EventVisibility.Unlisted),
            FriendsOnly = rows.Count(row => row.Visibility == EventVisibility.FriendsOnly),
            PhotosDisabled = rows.Count(row => !row.PhotosEnabled),
            CommentsDisabled = rows.Count(row => !row.CommentsEnabled),
        }).SingleOrDefaultAsync(ct);

        var tagCounts = await db.Database.SqlQueryRaw<TagRow>("""
            SELECT tag tag, COUNT(DISTINCT id)::int count
            FROM events CROSS JOIN LATERAL unnest(tags) AS tag WHERE publish_state = 'published' GROUP BY tag
            """).ToListAsync(ct);
        var tags = tagCounts.ToDictionary(row => row.Tag, row => row.Count, StringComparer.OrdinalIgnoreCase);
        var zone = DateTimeZoneProviders.Tzdb["Europe/Tallinn"];
        var today = now.InZone(zone).Date;
        var start = today.PlusDays(-29).AtStartOfDayInZone(zone).ToInstant();
        var end = today.PlusDays(1).AtStartOfDayInZone(zone).ToInstant();
        var dayCounts = await db.Database.SqlQuery<EventDayCount>($"""
            SELECT to_char(created_at AT TIME ZONE 'Europe/Tallinn', 'YYYY-MM-DD') date, COUNT(*)::int count
            FROM events WHERE publish_state = 'published' AND created_at >= {start} AND created_at < {end}
            GROUP BY 1
            """).ToListAsync(ct);
        var days = dayCounts.ToDictionary(row => row.Date, row => row.Count, StringComparer.Ordinal);

        var duration = await db.Database.SqlQueryRaw<DurationRow>("""
            WITH durations AS (SELECT EXTRACT(epoch FROM end_at - start_at) / 60.0 AS minutes FROM events WHERE publish_state = 'published')
            SELECT COUNT(*) FILTER (WHERE minutes <= 15)::int le15,
                COUNT(*) FILTER (WHERE minutes > 15 AND minutes <= 30)::int le30,
                COUNT(*) FILTER (WHERE minutes > 30 AND minutes <= 60)::int le60,
                COUNT(*) FILTER (WHERE minutes > 60 AND minutes <= 120)::int le120,
                COUNT(*) FILTER (WHERE minutes > 120 AND minutes <= 240)::int le240,
                COUNT(*) FILTER (WHERE minutes > 240 AND minutes <= 360)::int le360,
                COUNT(*) FILTER (WHERE minutes > 360)::int gt360,
                percentile_cont(0.5) WITHIN GROUP (ORDER BY minutes::double precision) median
            FROM durations
            """).SingleAsync(ct);
        int[] counts = [duration.Le15, duration.Le30, duration.Le60, duration.Le120, duration.Le240, duration.Le360, duration.Gt360];
        return new EventStats(metrics?.Total ?? 0, metrics?.Active ?? 0, metrics?.Cancelled ?? 0, metrics?.Hidden ?? 0,
            Enumerable.Range(-29, 30).Select(offset => NodaTime.Text.LocalDatePattern.Iso.Format(today.PlusDays(offset)))
                .Select(date => new EventDayCount(date, days.GetValueOrDefault(date))).ToArray(),
            Enum.GetValues<EventTag>().Select(tag => new EventTagCount(tag, tags.GetValueOrDefault(tag.ToString())))
                .OrderByDescending(row => row.Count).ToArray(),
            new VisibilityStats(metrics?.Public ?? 0, metrics?.Unlisted ?? 0, metrics?.FriendsOnly ?? 0),
            new DurationStats(BucketKeys.Select((key, index) => new DurationBucket(key, counts[index])).ToArray(), duration.Median),
            metrics?.PhotosDisabled ?? 0, metrics?.CommentsDisabled ?? 0);
    }

    private sealed record TagRow(string Tag, int Count);
    private sealed record DurationRow(int Le15, int Le30, int Le60, int Le120, int Le240, int Le360, int Gt360, double? Median);
}
