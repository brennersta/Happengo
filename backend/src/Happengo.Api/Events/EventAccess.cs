using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Infrastructure.Auth;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events;

/// <summary>Public contracts used by other features to inspect events and attendance rules.</summary>
public sealed record EventAttendanceContext(
    Guid OwnerId,
    EventVisibility Visibility,
    ApprovalMode ApprovalMode,
    Instant EndAt,
    Instant? CancelledAt,
    bool IsInvited,
    bool ShareTokenMatches);

public sealed record EventModerationSummary(Guid Id, string Title, string? Description, string Address, bool IsHidden, string? HiddenSource);

public sealed record ReadableEventContext(Guid OwnerId, Instant StartAt, Instant EndAt, Instant? CancelledAt);

public static class EventAccess
{
    // Hold the event row until the transaction completes so attendance and interest
    // transitions for the same event cannot race.
    public static Task LockForUpdateAsync(HappengoDbContext db, Guid eventId, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM events WHERE id = {eventId} FOR UPDATE", ct);

    public static async Task<ReadableEventContext?> FindReadableAsync(
        HappengoDbContext db, Guid eventId, Viewer viewer, Instant now, string? shareToken,
        CancellationToken cancellationToken)
    {
        var events = db.Events.AsNoTracking().Where(row => row.Id == eventId);
        var context = await Project(events.VisibleTo(db, viewer, now, EventReadScope.Direct))
            .SingleOrDefaultAsync(cancellationToken);
        if (context is not null || shareToken is null || !ShareToken.TryCanonicalize(shareToken, out var canonical))
        {
            return context;
        }

        return await Project(events.VisibleByShareToken(canonical, now)).SingleOrDefaultAsync(cancellationToken);

        static IQueryable<ReadableEventContext> Project(IQueryable<Event> query) =>
            query.Select(row => new ReadableEventContext(row.OwnerId, row.StartAt, row.EndAt, row.CancelledAt));
    }

    public static async Task<IReadOnlyList<EventModerationSummary>> GetModerationSummariesAsync(
        HappengoDbContext db,
        IReadOnlyCollection<Guid> eventIds,
        CancellationToken cancellationToken) =>
        await db.Events.AsNoTracking().Where(row => eventIds.Contains(row.Id))
            .Select(row => new EventModerationSummary(row.Id, row.Title, row.Description, row.Address, row.HiddenAt != null, row.HideSource))
            .ToListAsync(cancellationToken);

    public static async Task<bool> HideAsync(
        HappengoDbContext db,
        Guid eventId,
        Instant hiddenAt,
        string reason,
        CancellationToken cancellationToken,
        bool automatic = false)
    {
        var row = await db.Events.FirstOrDefaultAsync(item => item.Id == eventId, cancellationToken);
        if (row is null || row.HideSource == "moderator" || (automatic && row.HiddenAt is not null)) return false;
        row.HiddenAt ??= hiddenAt;
        row.HideSource = automatic ? "auto_reports" : "moderator";
        row.HideReason = reason;
        return true;
    }

    public static async Task<bool> RestoreAsync(HappengoDbContext db, Guid eventId, CancellationToken cancellationToken)
    {
        var row = await db.Events.FirstOrDefaultAsync(item => item.Id == eventId && item.HiddenAt != null, cancellationToken);
        if (row is null) return false;
        row.HiddenAt = null;
        row.HideSource = null;
        row.HideReason = null;
        return true;
    }

    public static Task<bool> ExistsAsync(
        HappengoDbContext db,
        Guid eventId,
        CancellationToken cancellationToken) =>
        db.Events.AsNoTracking().AnyAsync(e => e.Id == eventId, cancellationToken);

    public static Task<bool> IsVisibleAsync(
        HappengoDbContext db,
        Guid eventId,
        Guid userId,
        NodaTime.Instant now,
        CancellationToken cancellationToken) =>
        db.Events.AsNoTracking()
            .VisibleTo(db, new Happengo.Api.Infrastructure.Auth.Viewer(userId), now, EventReadScope.Direct)
            .AnyAsync(row => row.Id == eventId, cancellationToken);

    public static Task<bool> IsOwnerAsync(
        HappengoDbContext db,
        Guid eventId,
        Guid userId,
        CancellationToken cancellationToken) =>
        db.Events.AsNoTracking().AnyAsync(e => e.Id == eventId && e.OwnerId == userId, cancellationToken);

    public static Task<EventAttendanceContext?> FindAttendanceContextAsync(
        HappengoDbContext db,
        Guid eventId,
        Guid userId,
        string? shareToken,
        CancellationToken cancellationToken)
    {
        // Compare the hash only.
        byte[]? tokenHash = null;
        if (!string.IsNullOrEmpty(shareToken) && ShareToken.TryCanonicalize(shareToken, out var canonical))
        {
            tokenHash = ShareToken.Hash(canonical);
        }

        var compareHash = tokenHash is not null;
        var hash = tokenHash ?? [];
        return db.Events.AsNoTracking()
            .Where(e => e.Id == eventId)
            .Select(e => new EventAttendanceContext(
                e.OwnerId,
                e.Visibility,
                e.ApprovalMode,
                e.EndAt,
                e.CancelledAt,
                db.EventInvites.Any(invite => invite.EventId == e.Id && invite.InviteeUserId == userId),
                compareHash && e.ShareTokenHash == hash))
            .FirstOrDefaultAsync(cancellationToken);
    }
}
