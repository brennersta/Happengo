using Happengo.Api.Events.Views;
using Happengo.Api.Identity.Profile;
using Happengo.Api.Identity;
using Happengo.Api.Attendance;
using NodaTime;
using System.Text.Json.Serialization;
using Happengo.Api.Friends;
using Happengo.Api.Interest;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Media;
using Microsoft.EntityFrameworkCore;

namespace Happengo.Api.Events;

public sealed record EventResponse(
    Guid Id,
    string Title,
    string? Description,
    DateTimeOffset StartAt,
    DateTimeOffset EndAt,
    string TimeZoneId,
    string Address,
    IReadOnlyList<EventTag> Tags,
    EventVisibility Visibility,
    ApprovalMode ApprovalMode,
    bool HappeningNow,
    bool IsOwner,
    int AttendingCount,
    int InterestedCount,
    bool IsInterested,
    double Longitude,
    double Latitude,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    string? ShareToken,
    IReadOnlyList<string>? InvitedFriendTags,
    DateTimeOffset? CancelledAt,
    FriendsGoingResponse? FriendsGoing,
    string? CoverPhotoUrl,
    ModerationState ModerationState,
    bool PhotosEnabled,
    bool CommentsEnabled,
    Guid? HostUserId,
    string? HostDisplayName,
    IReadOnlyList<EventPhotoResponse> Photos,
    int PhotoCount,
    bool CanUploadPhotos,
    DateTimeOffset? PhotoUploadsClosesAt,
    AttendanceStatus? MyAttendanceStatus,
    VerificationBadge? HostVerification = null,
    string? HostAvatarUrl = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? PreviewOpenCount = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? PageViewCount = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ExternalUrl = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Imported = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? SourceName = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? SourceUrl = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? SourceLicense = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? OrganiserName = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Languages = null);

public enum ModerationState
{
    [JsonStringEnumMemberName("none")] None,
    [JsonStringEnumMemberName("under_review")] UnderReview,
    [JsonStringEnumMemberName("hidden")] Hidden,
}

public sealed record EventMapResponse(
    IReadOnlyList<EventResponse> Items,
    int Limit,
    bool Truncated);

public sealed record FriendsGoingResponse(int Count, IReadOnlyList<string> Names);

internal static class EventMapping
{
    public static EventResponse ToResponse(
        this Event e,
        Guid? viewerId,
        NodaTime.Instant now,
        int attendingCount,
        IReadOnlyList<string>? invitedFriendTags = null,
        FriendsGoingResponse? friendsGoing = null,
        string? coverPhotoUrl = null,
        int interestedCount = 0,
        bool isInterested = false,
        EventGallery? gallery = null,
        AttendanceStatus? attendanceStatus = null,
        ProfileIdentity? host = null,
        bool viewerSuspended = false,
        bool firstPhotoOnly = false, ViewTotals? viewTotals = null) =>
        new(
            e.Id,
            e.Title,
            e.Description,
            e.StartAt.ToDateTimeOffset(),
            e.EndAt.ToDateTimeOffset(),
            e.TimeZoneId,
            e.Address,
            e.Tags,
            e.Visibility,
            e.ApprovalMode,
            HappeningNow: e.CancelledAt is null && e.StartAt <= now && now < e.EndAt,
            IsOwner: viewerId is not null && e.OwnerId == viewerId,
            attendingCount,
            interestedCount,
            isInterested,
            Longitude: e.Location.X,
            Latitude: e.Location.Y,
            // Event reads never include the token.
            ShareToken: null,
            // Null for everyone except the owner, so the tags are not omitted from the contract
            // and are still absent as values for other readers.
            InvitedFriendTags: viewerId is not null && e.OwnerId == viewerId ? invitedFriendTags ?? [] : null,
            CancelledAt: e.CancelledAt?.ToDateTimeOffset(),
            FriendsGoing: friendsGoing,
            CoverPhotoUrl: coverPhotoUrl,
            ModerationState: viewerId != null && viewerId == e.OwnerId && e.HiddenAt is not null
                ? e.HideSource == "auto_reports" ? ModerationState.UnderReview : ModerationState.Hidden
                : ModerationState.None,
            PhotosEnabled: e.PhotosEnabled,
            CommentsEnabled: e.CommentsEnabled,
            HostUserId: viewerId is not null || host?.Verification is not null ? e.OwnerId : null,
            HostDisplayName: host?.Verification is not null || (viewerId is not null && !firstPhotoOnly) ? host?.DisplayName : null,
            Photos: gallery?.Photos ?? [],
            PhotoCount: gallery?.VisibleCount ?? 0,
            CanUploadPhotos: !viewerSuspended && viewerId is not null && (viewerId == e.OwnerId || attendanceStatus == AttendanceStatus.Attending)
                && e.PhotosEnabled && e.CancelledAt is null && now <= e.EndAt + Duration.FromHours(EventPhotoAccess.PhotoUploadGraceHours)
                && (gallery?.TotalCount ?? 0) < EventPhotoAccess.Limit,
            PhotoUploadsClosesAt: e.CancelledAt is null
                ? (e.EndAt + Duration.FromHours(EventPhotoAccess.PhotoUploadGraceHours)).ToDateTimeOffset() : null,
            MyAttendanceStatus: attendanceStatus,
            HostVerification: host?.Verification,
            HostAvatarUrl: !firstPhotoOnly && (viewerId is not null || host?.Verification is not null) ? host?.AvatarUrl : null,
            PreviewOpenCount: viewTotals?.Preview, PageViewCount: viewTotals?.Page,
            ExternalUrl: firstPhotoOnly ? null : e.ExternalUrl,
            Imported: e.Imported ? true : null, SourceName: e.SourceName, SourceUrl: e.SourceUrl,
            SourceLicense: e.SourceLicense, OrganiserName: e.OrganiserName, Languages: e.Languages.Count > 0 ? e.Languages : null);

    public static async Task<EventResponse[]> ToResponsesAsync(
        this IReadOnlyList<Event> events,
        HappengoDbContext db,
        Guid? viewerId,
        NodaTime.Instant now,
        IReadOnlyDictionary<Guid, int> counts,
        IEventPhotoStorage storage, ILoggerFactory loggerFactory,
        CancellationToken cancellationToken, bool firstPhotoOnly = false)
    {
        var eventIds = events.Select(e => e.Id).ToArray();
        var interestedCounts = await InterestAccess.CountsAsync(db, eventIds, cancellationToken);
        var marked = viewerId is Guid interestedViewer
            ? await InterestAccess.MarkedEventIdsAsync(db, eventIds, interestedViewer, cancellationToken)
            : [];
        var ownedIds = events
            .Where(e => viewerId is not null && e.OwnerId == viewerId)
            .Select(e => e.Id)
            .ToArray();
        var labels = new Dictionary<Guid, string[]>();
        if (ownedIds.Length > 0)
        {
            var rows = await db.EventInvitedFriendTags.AsNoTracking()
                .Where(tag => ownedIds.Contains(tag.EventId))
                .OrderBy(tag => tag.Label)
                .ToListAsync(cancellationToken);
            labels = rows
                .GroupBy(tag => tag.EventId)
                .ToDictionary(group => group.Key, group => group.Select(tag => tag.Label).ToArray());
        }

        var friendsGoing = new Dictionary<Guid, FriendsGoingResponse>();
        if (viewerId is Guid currentViewerId && events.Count > 0)
        {
            var entries = await FriendAccess.GoingToEventsAsync(
                db,
                currentViewerId,
                eventIds,
                cancellationToken);
            friendsGoing = entries
                .GroupBy(entry => entry.EventId)
                .ToDictionary(
                    group => group.Key,
                    group => new FriendsGoingResponse(
                        group.Count(),
                        group.Select(entry => entry.DisplayName)
                            .Where(name => !string.IsNullOrWhiteSpace(name))
                            .Take(3)
                            .Select(name => name!)
                            .ToArray()));
        }

        var logger = loggerFactory.CreateLogger("Happengo.Api.Events.EventMapping");
        var galleries = await EventPhotoAccess.ForEventsAsync(db,
            events.Select(row => new PhotoEventContext(row.Id, row.OwnerId, row.PhotosEnabled)).ToArray(),
            viewerId, now, firstPhotoOnly, storage, logger, cancellationToken);
        var statuses = viewerId is Guid attendee
            ? await AttendanceAccess.StatusesAsync(db, eventIds, attendee, cancellationToken)
            : new Dictionary<Guid, AttendanceStatus>();
        var hosts = await AvatarAccess.ForUsersAsync(db, events.Select(row => row.OwnerId).OfType<Guid>().Distinct().ToArray(),
            viewerId, now, storage, logger, cancellationToken, includeAvatars: !firstPhotoOnly, verifiedAvatarsOnly: viewerId is null);
        var viewerSuspended = viewerId is Guid viewer && await UserDirectory.IsSuspendedForWritesAsync(db, viewer, now, cancellationToken);
        var moderator = eventIds.Length > 0 && viewerId is { } userId && await UserDirectory.IsModeratorAsync(db, userId, cancellationToken);
        var totals = await EventPopularity.TotalsAsync(db,
            moderator ? eventIds : ownedIds, cancellationToken);
        return await Task.WhenAll(events.Select(async e =>
        {
            var gallery = galleries.GetValueOrDefault(e.Id);
            var coverUrl = e.Imported
                ? await ImportedCoverStorage.ReadUrlAsync(storage, e.CoverBlobName, now, logger, cancellationToken)
                : gallery?.Photos.FirstOrDefault(photo => photo.UploadedByUserId == e.OwnerId)?.ThumbUrl;
            return e.ToResponse(
                viewerId,
                now,
                counts.GetValueOrDefault(e.Id),
                viewerId == e.OwnerId ? labels.GetValueOrDefault(e.Id) ?? [] : null,
                viewerId is null ? null : friendsGoing.GetValueOrDefault(e.Id) ?? new FriendsGoingResponse(0, []),
                coverUrl,
                interestedCounts.GetValueOrDefault(e.Id),
                marked.Contains(e.Id),
                gallery,
                statuses.TryGetValue(e.Id, out var status) ? status : null,
                e.OwnerId is { } hostId ? hosts.GetValueOrDefault(hostId) : null,
                viewerSuspended, firstPhotoOnly, moderator || e.OwnerId == viewerId ? totals.GetValueOrDefault(e.Id) : null);
        }));
    }
}
