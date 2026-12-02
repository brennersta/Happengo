using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Happengo.Api.Infrastructure.Persistence;
using NodaTime;

namespace Happengo.Api.Reports;

public sealed record ModerationReportGroup(
    ReportTargetType TargetType,
    Guid TargetId,
    int ReportCount,
    int TotalReportCount,
    Instant LatestReportedAt,
    Instant? LatestResolvedAt,
    Guid? ContextEventId,
    IReadOnlyList<ReportReason> Reasons);

public sealed record ReportsByTarget(int Event, int Incident, int Comment, int Photo, int User);
public sealed record AutoHiddenStats(int Events, int Comments, int Photos);
public sealed record ReportStats(int OpenItems, int PriorityItems, ReportsByTarget OpenByTargetType,
    AutoHiddenStats AutoHiddenNow, int Resolved30d, int ReportsFiled24h);

public static class ReportAccess
{
    public const int PriorityThreshold = 3;

    public static async Task<ReportStats> StatsAsync(HappengoDbContext db, Instant now, CancellationToken ct)
    {
        var cutoff = now - Duration.FromDays(30);
        var day = now - Duration.FromDays(1);
        var totals = await db.Database.SqlQuery<StatsRow>($"""
            WITH valid_reports AS (
                SELECT r.*, COALESCE(e.hide_source, c.hide_source, p.hide_source, '') AS hidden_source, i.closed_at
                FROM reports r
                LEFT JOIN events e ON r.target_type = 'event' AND e.id = r.target_id
                LEFT JOIN incidents i ON r.target_type = 'incident' AND i.id = r.target_id
                LEFT JOIN comments c ON r.target_type = 'comment' AND c.id = r.target_id
                LEFT JOIN event_photos p ON r.target_type = 'photo' AND p.id = r.target_id
                LEFT JOIN users u ON r.target_type = 'user' AND u.id = r.target_id
                WHERE COALESCE(e.id, i.id, c.id, p.id, u.id) IS NOT NULL OR r.resolved_at IS NOT NULL
            ), open_items AS (
                SELECT target_type, target_id, COUNT(*) AS open_count
                FROM valid_reports WHERE resolved_at IS NULL AND hidden_source <> 'moderator' AND closed_at IS NULL
                GROUP BY target_type, target_id
            )
            SELECT COUNT(*)::int open, COUNT(*) FILTER (WHERE open_count >= {PriorityThreshold})::int priority,
                COUNT(*) FILTER (WHERE target_type = 'event')::int events,
                COUNT(*) FILTER (WHERE target_type = 'incident')::int incidents,
                COUNT(*) FILTER (WHERE target_type = 'comment')::int comments,
                COUNT(*) FILTER (WHERE target_type = 'photo')::int photos,
                COUNT(*) FILTER (WHERE target_type = 'user')::int users,
                (SELECT COUNT(*)::int FROM events WHERE hide_source = 'auto_reports') hidden_events,
                (SELECT COUNT(*)::int FROM comments WHERE hide_source = 'auto_reports') hidden_comments,
                (SELECT COUNT(*)::int FROM event_photos WHERE hide_source = 'auto_reports') hidden_photos,
                (SELECT COUNT(*)::int FROM valid_reports WHERE resolved_at >= {cutoff}) resolved,
                (SELECT COUNT(*)::int FROM valid_reports WHERE created_at >= {day}) filed
            FROM open_items
            """).SingleAsync(ct);
        return new ReportStats(totals.Open, totals.Priority,
            new ReportsByTarget(totals.Events, totals.Incidents, totals.Comments, totals.Photos, totals.Users),
            new AutoHiddenStats(totals.HiddenEvents, totals.HiddenComments, totals.HiddenPhotos), totals.Resolved, totals.Filed);
    }

    private sealed record StatsRow(int Open, int Priority, int Events, int Incidents, int Comments, int Photos,
        int Users, int HiddenEvents, int HiddenComments, int HiddenPhotos, int Resolved, int Filed);

    public static Task LockTargetAsync(HappengoDbContext db, ReportTargetType type, Guid id, CancellationToken ct)
    {
        var key = $"report-target:{ReportConfiguration.TargetTypeToStored(type)}:{id:N}";
        return db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);
    }

    public static Task<int> ResolveAsync(HappengoDbContext db, ReportTargetType type, Guid id, Guid actor, string resolution, Instant now, CancellationToken ct) =>
        db.Reports.Where(row => row.TargetType == type && row.TargetId == id && row.ResolvedAt == null)
            .ExecuteUpdateAsync(update => update.SetProperty(row => row.ResolvedAt, now)
                .SetProperty(row => row.ResolvedBy, actor).SetProperty(row => row.Resolution, resolution), ct);

    public static Task<int> ResolveFirstAsync(HappengoDbContext db, ReportTargetType type, Guid id, Guid actor, Instant now, CancellationToken ct)
    {
        var first = db.Reports.Where(row => row.TargetType == type && row.TargetId == id && row.ResolvedAt == null)
            .OrderBy(row => row.CreatedAt).ThenBy(row => row.Id).Select(row => row.Id).Take(1);
        return db.Reports.Where(row => first.Contains(row.Id))
            .ExecuteUpdateAsync(update => update.SetProperty(row => row.ResolvedAt, now)
                .SetProperty(row => row.ResolvedBy, actor).SetProperty(row => row.Resolution, "actioned"), ct);
    }

    public static async Task<IReadOnlyList<ModerationReportGroup>> ModerationQueueAsync(
        HappengoDbContext db,
        CancellationToken cancellationToken)
    {
        var groups = await db.Reports.AsNoTracking()
            .GroupBy(row => new { row.TargetType, row.TargetId })
            .Select(rows => new
            {
                rows.Key.TargetType,
                rows.Key.TargetId,
                ReportCount = rows.Count(row => row.ResolvedAt == null),
                TotalReportCount = rows.Count(),
                LatestReportedAt = rows.Max(row => row.CreatedAt),
                LatestResolvedAt = rows.Max(row => row.ResolvedAt),
                ContextEventId = rows.OrderBy(row => row.ResolvedAt != null).ThenBy(row => row.CreatedAt).ThenBy(row => row.Id)
                    .Select(row => row.ContextEventId).FirstOrDefault()
            })
            .ToListAsync(cancellationToken);
        var reasons = await db.Reports.AsNoTracking()
            .Select(row => new { row.TargetType, row.TargetId, row.Reason })
            .ToListAsync(cancellationToken);
        var reasonGroups = reasons.GroupBy(row => (row.TargetType, row.TargetId))
            .ToDictionary(group => group.Key, group => (IReadOnlyList<ReportReason>)group.Select(row => row.Reason).Distinct().ToArray());
        return groups.Select(row => new ModerationReportGroup(
                row.TargetType, row.TargetId, row.ReportCount, row.TotalReportCount, row.LatestReportedAt, row.LatestResolvedAt, row.ContextEventId,
                reasonGroups.GetValueOrDefault((row.TargetType, row.TargetId), [])))
            .ToArray();
    }
}

internal sealed class ReportConfiguration : IEntityTypeConfiguration<Report>
{
    public void Configure(EntityTypeBuilder<Report> builder)
    {
        builder.ToTable("reports", table =>
        {
            table.HasCheckConstraint("ck_reports_target_type", "target_type IN ('event', 'incident', 'comment', 'photo', 'user')");
            table.HasCheckConstraint("ck_reports_resolution", "(resolved_at IS NULL AND resolution IS NULL AND resolved_by IS NULL) OR (resolved_at IS NOT NULL AND resolution IS NOT NULL AND resolution IN ('dismissed', 'actioned'))");
            table.HasCheckConstraint("ck_reports_reason", "reason IN ('inappropriate_content', 'spam_scam', 'fake_misleading', 'harassment_unsafe')");
        });
        builder.HasKey(row => row.Id);
        builder.Property(row => row.Id).HasDefaultValueSql("gen_random_uuid()");
        builder.Property(row => row.TargetType).HasConversion(value => TargetTypeToStored(value), value => TargetTypeFromStored(value)).HasMaxLength(16).IsRequired();
        builder.Property(row => row.Reason).HasConversion(value => ReasonToStored(value), value => ReasonFromStored(value)).HasMaxLength(32).IsRequired();
        builder.Property(row => row.Resolution).HasMaxLength(16);
        builder.HasIndex(row => new { row.TargetType, row.TargetId }).HasFilter("resolved_at IS NULL");
        builder.HasIndex(row => new { row.ReporterUserId, row.TargetType, row.TargetId }).IsUnique();
        builder.HasIndex(row => new { row.TargetType, row.TargetId, row.CreatedAt });
    }

    internal static string TargetTypeToStored(ReportTargetType value) => value.ToString().ToLowerInvariant();
    internal static ReportTargetType TargetTypeFromStored(string value) => Enum.Parse<ReportTargetType>(value, ignoreCase: true);
    internal static string ReasonToStored(ReportReason value) => value switch
    {
        ReportReason.InappropriateContent => "inappropriate_content",
        ReportReason.SpamScam => "spam_scam",
        ReportReason.FakeMisleading => "fake_misleading",
        ReportReason.HarassmentUnsafe => "harassment_unsafe",
        _ => throw new ArgumentOutOfRangeException(nameof(value)),
    };
    internal static ReportReason ReasonFromStored(string value) => value switch
    {
        "inappropriate_content" => ReportReason.InappropriateContent,
        "spam_scam" => ReportReason.SpamScam,
        "fake_misleading" => ReportReason.FakeMisleading,
        "harassment_unsafe" => ReportReason.HarassmentUnsafe,
        _ => throw new ArgumentOutOfRangeException(nameof(value)),
    };
}
