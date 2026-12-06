using Happengo.Api.Attendance;
using Happengo.Api.Media;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Infrastructure.Auth;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events;

/// <summary>Public contracts used by other features to inspect events and attendance rules.</summary>
public sealed record EventAttendanceContext(
    Guid? OwnerId,
    EventVisibility Visibility,
    ApprovalMode ApprovalMode,
    Instant EndAt,
    Instant? CancelledAt,
    bool IsInvited,
    bool ShareTokenMatches);

public sealed record EventModerationSummary(Guid Id, Guid? OwnerId, string Title, string? Description, string Address, bool IsHidden, string? HiddenSource);

public sealed record ReadableEventContext(Guid? OwnerId, Instant StartAt, Instant EndAt, Instant? CancelledAt, bool PhotosEnabled, bool CommentsEnabled);

public sealed class EventPhotoOwner
{
    public Guid EventId { get; init; }
    public Guid? OwnerId { get; init; }
    public string? CoverBlobName { get; init; }
}

public static class EventAccess
{
    public static IQueryable<EventPhotoOwner> PhotoOwners(HappengoDbContext db) =>
        db.Events.Select(row => new EventPhotoOwner { EventId = row.Id, OwnerId = row.OwnerId, CoverBlobName = row.CoverBlobName });

    public static async Task SetUploadedCoverAsync(HappengoDbContext db, Guid eventId, string blobName, CancellationToken ct)
    {
        var item = await db.Events.SingleAsync(row => row.Id == eventId, ct);
        item.CoverBlobName = blobName;
    }

    public static async Task<bool> TrySetCoverAsync(HappengoDbContext db, Guid eventId, Guid ownerId, string blobName, CancellationToken ct)
    {
        var item = await db.Events.SingleOrDefaultAsync(row => row.Id == eventId && row.OwnerId == ownerId &&
            row.CancelledAt == null && row.PhotosEnabled, ct);
        if (item is null) return false;
        item.CoverBlobName = blobName;
        return true;
    }

    public static Task<Dictionary<Guid, int>> HostedCountsAsync(HappengoDbContext db, Guid[] owners, CancellationToken ct) =>
        db.Set<Event>().Where(e => e.OwnerId != null && owners.Contains(e.OwnerId.Value)).GroupBy(e => e.OwnerId!.Value)
            .Select(group => new { Owner = group.Key, Count = group.Count() })
            .ToDictionaryAsync(row => row.Owner, row => row.Count, ct);

    public static Task<bool> HasReadableHostedEventAsync(HappengoDbContext db, Guid host, Viewer viewer, Instant now, CancellationToken ct) =>
        db.Events.AsNoTracking().Where(row => row.OwnerId == host && row.EndAt > now - Duration.FromDays(7))
            .VisibleTo(db, viewer, now, EventReadScope.Direct).AnyAsync(ct);

    public static async Task<IReadOnlyList<EventResponse>> UpcomingHostedEventsAsync(HappengoDbContext db, Guid host,
        Viewer viewer, Instant now, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        var rows = await db.Events.AsNoTracking()
            .Where(row => row.OwnerId == host && row.EndAt > now && row.CancelledAt == null && row.HiddenAt == null)
            .VisibleTo(db, viewer, now, EventReadScope.Direct)
            .OrderBy(row => row.StartAt).ThenBy(row => row.Id).Take(20).ToListAsync(ct);
        var counts = await AttendanceAccess.AttendingCountsAsync(db, rows.Select(row => row.Id).ToArray(), ct);
        return await rows.ToResponsesAsync(db, viewer.UserId, now, counts, storage, loggerFactory, ct, firstPhotoOnly: true);
    }

    // Hold the event row until the transaction completes so attendance and interest
    // transitions for the same event cannot race.
    public static Task LockForUpdateAsync(HappengoDbContext db, Guid eventId, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM events WHERE id = {eventId} FOR UPDATE", ct);

    public static Task<Guid?> FindOwnerAsync(HappengoDbContext db, Guid eventId, CancellationToken ct) =>
        db.Events.Where(row => row.Id == eventId).Select(row => row.OwnerId).SingleOrDefaultAsync(ct);

    public static async Task<EventResponse?> PhotoMutationResponseAsync(HappengoDbContext db, Guid eventId, Guid userId,
        Instant now, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        var row = await db.Events.AsNoTracking().SingleOrDefaultAsync(item => item.Id == eventId, ct);
        if (row is null) return null;
        var counts = await AttendanceAccess.AttendingCountsAsync(db, [eventId], ct);
        return (await new[] { row }.ToResponsesAsync(db, userId, now, counts, storage, loggerFactory, ct))[0];
    }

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

        return await Project(events.VisibleByShareToken(db, canonical, now)).SingleOrDefaultAsync(cancellationToken);

        static IQueryable<ReadableEventContext> Project(IQueryable<Event> query) =>
            query.Select(row => new ReadableEventContext(row.OwnerId, row.StartAt, row.EndAt, row.CancelledAt, row.PhotosEnabled, row.CommentsEnabled));
    }

    public static async Task<IReadOnlyList<EventModerationSummary>> GetModerationSummariesAsync(
        HappengoDbContext db,
        IReadOnlyCollection<Guid> eventIds,
        CancellationToken cancellationToken) =>
        await db.Events.AsNoTracking().Where(row => eventIds.Contains(row.Id))
            .Select(row => new EventModerationSummary(row.Id, row.OwnerId, row.Title, row.Description, row.Address, row.HiddenAt != null, row.HideSource))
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
        Instant now,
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
        return db.Events.AsNoTracking().WithVisibleModeration(db, new Viewer(userId), now)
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
