using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Incidents;

public sealed record IncidentModerationSummary(Guid Id, Guid ReporterId, IncidentCategory Category, string Description, string Address, bool IsActive, bool IsClosed);

public sealed record IncidentCategoryCount(IncidentCategory Category, int Count);
public sealed record IncidentStats(int Total, int ActiveNow, IReadOnlyList<IncidentCategoryCount> ByCategory);

public static class IncidentAccess
{
    public static async Task<IncidentStats> StatsAsync(HappengoDbContext db, Instant now, CancellationToken ct)
    {
        var confirmation = now - Duration.FromHours(2);
        var created = now - Duration.FromHours(12);
        var rows = await db.Incidents.GroupBy(item => item.Category).Select(group => new
        {
            Category = group.Key,
            Count = group.Count(),
            Active = group.Count(row => row.ClosedAt == null && row.LastConfirmedAt > confirmation && row.CreatedAt > created),
        }).ToListAsync(ct);
        var counts = rows.ToDictionary(row => row.Category, row => row.Count);
        return new IncidentStats(rows.Sum(row => row.Count), rows.Sum(row => row.Active),
            Enum.GetValues<IncidentCategory>().Select(category => new IncidentCategoryCount(category, counts.GetValueOrDefault(category))).ToArray());
    }

    public static async Task<Guid?> FindReportableOwnerAsync(HappengoDbContext db, Guid incidentId, Instant now, CancellationToken cancellationToken)
    {
        var row = await db.Incidents.AsNoTracking().Where(item => item.Id == incidentId)
            .Select(item => new { item.ReporterId, item.CreatedAt, item.LastConfirmedAt, item.ClosedAt }).FirstOrDefaultAsync(cancellationToken);
        return row is not null && IncidentActivity.IsActive(row.CreatedAt, row.LastConfirmedAt, row.ClosedAt, now)
            ? row.ReporterId
            : null;
    }

    public static Task<bool> ExistsAsync(HappengoDbContext db, Guid incidentId, CancellationToken cancellationToken) =>
        db.Incidents.AsNoTracking().AnyAsync(row => row.Id == incidentId, cancellationToken);

    public static async Task<IReadOnlyList<IncidentModerationSummary>> GetModerationSummariesAsync(
        HappengoDbContext db,
        IReadOnlyCollection<Guid> incidentIds,
        Instant now,
        CancellationToken cancellationToken) =>
        await db.Incidents.AsNoTracking().Where(row => incidentIds.Contains(row.Id))
            .Select(row => new IncidentModerationSummary(row.Id, row.ReporterId, row.Category, row.Description, row.Address,
                row.ClosedAt == null && row.LastConfirmedAt > now - Duration.FromHours(2) && row.CreatedAt > now - Duration.FromHours(12), row.ClosedAt != null))
            .ToListAsync(cancellationToken);

    public static async Task<bool> CloseByModeratorAsync(
        HappengoDbContext db,
        Guid incidentId,
        Guid moderatorId,
        Instant closedAt,
        CancellationToken cancellationToken)
    {
        var incident = await db.Incidents.FirstOrDefaultAsync(row => row.Id == incidentId, cancellationToken);
        if (incident is null || !IncidentActivity.IsActive(incident.CreatedAt, incident.LastConfirmedAt, incident.ClosedAt, closedAt)) return false;
        incident.ClosedAt = closedAt;
        incident.ClosedBy = moderatorId;
        incident.CloseReason = "moderator";
        return true;
    }
}
