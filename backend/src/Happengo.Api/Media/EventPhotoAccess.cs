using Happengo.Api.Identity.Profile;
using Happengo.Api.Events;
using Happengo.Api.Identity;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Media;

public sealed record EventPhotoResponse(Guid Id, string Url, string ThumbUrl, int? Width, int? Height,
    ModerationState ModerationState, Guid UploadedByUserId, string? UploadedByDisplayName, bool CanDelete, DateTimeOffset UploadedAt, string? UploaderAvatarUrl = null);

public sealed record PhotoEventContext(Guid EventId, Guid? OwnerId, bool PhotosEnabled);
public sealed record EventGallery(IReadOnlyList<EventPhotoResponse> Photos, int VisibleCount, int TotalCount);

public sealed record PhotoStats(int WithPhotos, int Total, int Hidden, int ByAttendees);

public static class EventPhotoAccess
{
    public const int Limit = 10;
    public const int PhotoUploadGraceHours = 24;

    public static Task<PhotoStats> StatsAsync(HappengoDbContext db, CancellationToken ct) =>
        db.Database.SqlQueryRaw<PhotoStats>("""
            SELECT COUNT(DISTINCT p.event_id)::int with_photos, COUNT(*)::int total,
                COUNT(*) FILTER (WHERE p.hide_source = 'auto_reports')::int hidden,
                COUNT(*) FILTER (WHERE p.uploaded_by <> e.owner_id)::int by_attendees
            FROM event_photos p JOIN events e ON e.id = p.event_id
            """).SingleAsync(ct);

    public static DateTimeOffset SlotExpiry(Instant now)
    {
        const long slot = 15 * TimeSpan.TicksPerMinute;
        var ticks = now.ToDateTimeOffset().UtcTicks;
        return new DateTimeOffset(ticks - ticks % slot, TimeSpan.Zero).AddMinutes(30);
    }

    public static async Task<IReadOnlyDictionary<Guid, EventGallery>> ForEventsAsync(HappengoDbContext db,
        IReadOnlyList<PhotoEventContext> events, Guid? viewerId, Instant now, bool firstOnly, IEventPhotoStorage storage,
        ILogger logger, CancellationToken ct, bool moderator = false)
    {
        var visibleEvents = events.Where(item => moderator || item.PhotosEnabled || (viewerId != null && item.OwnerId == viewerId))
            .ToDictionary(item => item.EventId);
        if (visibleEvents.Count == 0) return new Dictionary<Guid, EventGallery>();

        var ids = visibleEvents.Keys.ToArray();
        var suspended = UserDirectory.SuspendedUserIds(db, now);
        var privilegedEvents = visibleEvents.Values.Where(item => moderator || (viewerId != null && item.OwnerId == viewerId))
            .Select(item => item.EventId).ToArray();
        var photos = db.EventPhotos.AsNoTracking().Where(row => ids.Contains(row.EventId));
        var owners = EventAccess.PhotoOwners(db);
        var candidates = photos.Select(row => new
        {
            Photo = row,
            OwnerPhoto = owners.Any(item => item.EventId == row.EventId && item.OwnerId == row.UploadedBy),
            ChosenCover = owners.Any(item => item.EventId == row.EventId && item.OwnerId == row.UploadedBy &&
                item.CoverBlobName == row.BlobName),
            Suspended = suspended.Contains(row.UploadedBy),
            Visible = privilegedEvents.Contains(row.EventId) || row.UploadedBy == viewerId
                || (row.HiddenAt == null && !suspended.Contains(row.UploadedBy)),
        });

        if (firstOnly)
        {
            var counts = candidates.GroupBy(row => row.Photo.EventId).Select(group => new
            {
                EventId = group.Key,
                Total = group.Count(),
                Visible = group.Count(row => row.Visible),
                FirstPosition = group.Min(row => row.Visible && row.ChosenCover ? (short?)row.Photo.Position : null)
                    ?? group.Min(row => row.Visible && row.OwnerPhoto ? (short?)row.Photo.Position : null),
            });
            var firstRows = await (
                from count in counts
                join row in photos on new { count.EventId, Position = count.FirstPosition }
                    equals new { row.EventId, Position = (short?)row.Position } into matches
                from row in matches.DefaultIfEmpty()
                select new { count.EventId, count.Total, count.Visible, Photo = row, Suspended = row != null && suspended.Contains(row.UploadedBy) }
            ).ToListAsync(ct);
            var firstNames = (await UserDirectory.DisplayNamesAsync(db,
                firstRows.Where(row => row.Photo != null).Select(row => row.Photo!.UploadedBy).Distinct().ToArray(), ct))
                .ToDictionary(item => item.Id, item => item.DisplayName);
            var firstGalleries = await Task.WhenAll(firstRows.Select(async row =>
            {
                var photo = row.Photo is { } first
                    ? await SignAsync(first, row.Suspended, firstNames.GetValueOrDefault(first.UploadedBy), viewerId,
                        visibleEvents[row.EventId].OwnerId, now, storage, logger, ct)
                    : null;
                return (row.EventId, Gallery: new EventGallery(photo is null ? [] : [photo], row.Visible, row.Total));
            }));
            return firstGalleries.ToDictionary(item => item.EventId, item => item.Gallery);
        }

        var rows = await candidates.OrderByDescending(row => row.ChosenCover).ThenByDescending(row => row.OwnerPhoto).ThenBy(row => row.Photo.Position).ToListAsync(ct);
        var uploaders = await AvatarAccess.ForUsersAsync(db, rows.Where(row => row.Visible).Select(row => row.Photo.UploadedBy)
            .Distinct().ToArray(), viewerId, now, storage, logger, ct);
        var galleries = await Task.WhenAll(rows.GroupBy(row => row.Photo.EventId).Select(async group =>
        {
            var owner = visibleEvents[group.Key].OwnerId;
            var visible = group.Where(row => row.Visible).ToArray();
            var mapped = await Task.WhenAll(visible.Select(row => SignAsync(row.Photo,
                row.Suspended, uploaders.GetValueOrDefault(row.Photo.UploadedBy)?.DisplayName, viewerId, owner, now, storage, logger, ct,
                uploaders.GetValueOrDefault(row.Photo.UploadedBy)?.AvatarUrl)));
            return (group.Key, Gallery: new EventGallery(mapped.OfType<EventPhotoResponse>().ToArray(), visible.Length, group.Count()));
        }));
        return galleries.ToDictionary(item => item.Key, item => item.Gallery);
    }

    public static async Task<Guid?> FindReportableUploaderAsync(HappengoDbContext db, Guid id, Viewer viewer, Instant now, string? shareToken, CancellationToken ct)
    {
        var photo = await db.EventPhotos.AsNoTracking().SingleOrDefaultAsync(row => row.Id == id, ct);
        if (photo is null) return null;
        var context = await EventAccess.FindReadableAsync(db, photo.EventId, viewer, now, shareToken, ct);
        if (context is null || (!context.PhotosEnabled && viewer.UserId != context.OwnerId)) return null;
        if (viewer.UserId == context.OwnerId) return context.OwnerId;
        if (viewer.UserId == photo.UploadedBy) return photo.UploadedBy;
        if (photo.HiddenAt != null || await UserDirectory.SuspendedUserIds(db, now).ContainsAsync(photo.UploadedBy, ct)) return null;
        return photo.UploadedBy;
    }

    public static async Task<bool> IsVisibleUploaderAsync(HappengoDbContext db, Guid eventId, Guid uploader, Guid viewer,
        Guid? owner, bool enabled, Instant now, CancellationToken ct)
    {
        if (!enabled && owner != viewer) return false;
        var suspended = UserDirectory.SuspendedUserIds(db, now);
        return await db.EventPhotos.AnyAsync(row => row.EventId == eventId && row.UploadedBy == uploader
            && (uploader == viewer || owner == viewer || (row.HiddenAt == null && !suspended.Contains(row.UploadedBy))), ct);
    }

    public static Task<bool> ExistsAsync(HappengoDbContext db, Guid id, CancellationToken ct) =>
        db.EventPhotos.AnyAsync(row => row.Id == id, ct);

    public static async Task<bool> HideAsync(HappengoDbContext db, Guid id, Instant now, string reason, CancellationToken ct)
    {
        var row = await db.EventPhotos.SingleOrDefaultAsync(item => item.Id == id && item.HiddenAt == null, ct);
        if (row is null) return false;
        row.HiddenAt = now;
        row.HideSource = "auto_reports";
        row.HideReason = reason;
        return true;
    }

    public static async Task<bool> RestoreAsync(HappengoDbContext db, Guid id, CancellationToken ct)
    {
        var row = await db.EventPhotos.SingleOrDefaultAsync(item => item.Id == id && item.HiddenAt != null, ct);
        if (row is null) return false;
        row.HiddenAt = null;
        row.HideSource = null;
        row.HideReason = null;
        return true;
    }

    internal static async Task<EventPhotoResponse?> SignAsync(EventPhoto photo, bool suspended, string? name, Guid? viewer,
        Guid? owner, Instant now, IEventPhotoStorage storage, ILogger logger, CancellationToken ct, string? uploaderAvatarUrl = null)
    {
        try
        {
            var expiry = SlotExpiry(now);
            var full = await storage.CreateReadUrlAsync(photo.BlobName, expiry, ct);
            var thumb = photo.ThumbBlobName is { } thumbName ? await storage.CreateReadUrlAsync(thumbName, expiry, ct) : full;
            var state = suspended && viewer != photo.UploadedBy ? ModerationState.Hidden : photo.HideSource switch
            {
                "auto_reports" => ModerationState.UnderReview,
                "moderator" => ModerationState.Hidden,
                _ => suspended ? ModerationState.Hidden : ModerationState.None,
            };
            return new EventPhotoResponse(photo.Id, full.AbsoluteUri, thumb.AbsoluteUri, photo.Width, photo.Height, state,
                photo.UploadedBy, name, (viewer != null && viewer == owner) || viewer == photo.UploadedBy, photo.CreatedAt.ToDateTimeOffset(), uploaderAvatarUrl);
        }
        catch (Exception exception) when (exception is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            logger.LogWarning(exception, "Could not create an event photo read URL for {BlobName}.", photo.BlobName);
            return null;
        }
    }

    public static async Task<IReadOnlyList<PhotoModerationSummary>> ModerationSummariesAsync(HappengoDbContext db, Guid[] ids, CancellationToken ct) =>
        await db.EventPhotos.AsNoTracking().Where(row => ids.Contains(row.Id))
            .Select(row => new PhotoModerationSummary(row.Id, row.EventId, row.UploadedBy, row.HideSource)).ToListAsync(ct);
}

public sealed record PhotoModerationSummary(Guid Id, Guid EventId, Guid UploaderId, string? HideSource);
