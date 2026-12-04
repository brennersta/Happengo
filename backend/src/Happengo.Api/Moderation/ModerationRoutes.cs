using Happengo.Api.Identity.Profile;
using Happengo.Api.Media;
using Happengo.Api.Comments;
using Happengo.Api.Events;
using Happengo.Api.Identity;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Incidents;
using Happengo.Api.Reports;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Moderation;

public sealed record ModerationActionRequest(string? Reason);
internal sealed record ModerationUser(Guid UserId, string? DisplayName, string? AvatarUrl, VerificationBadge? Verification,
    bool IsSuspended, DateTimeOffset CreatedAt, int HostedEventCount, bool IsModerator);
internal sealed record ModerationUsersResponse(ModerationUser[] Items, int Page, int PageSize, int TotalCount);
internal sealed record SuspendUserRequest(string? Reason, DateTimeOffset? Until = null,
    ReportTargetType? ContextTargetType = null, Guid? ContextTargetId = null);
internal sealed record ModerationQueueItem(
    ReportTargetType TargetType,
    Guid TargetId,
    string? Title,
    IncidentCategory? Category,
    string? Description,
    string? Address,
    int ReportCount,
    bool PriorityReview,
    DateTimeOffset LatestReportedAt,
    IReadOnlyList<ReportReason> Reasons,
    bool Resolved,
    string? HiddenSource,
    int TotalReportCount,
    bool IsHidden,
    bool IsClosed,
    string Status,
    ModerationSubject? Subject,
    Guid? EventId,
    string? EventTitle,
    string? CommentBody,
    DateTimeOffset? CommentCreatedAt,
    Guid? ContextEventId,
    string? ContextEventTitle,
    IReadOnlyList<EventPhotoResponse> Photos,
    EventPhotoResponse? Photo,
    string? HostDisplayName)
{
    public int OpenReportCount => ReportCount;
}
internal sealed record ModerationSummaryResponse(int OpenItems, int PriorityItems, int PendingVerificationRequests);
internal sealed record ModerationQueueResponse(IReadOnlyList<ModerationQueueItem> Items);
public sealed record ModerationActionResponse(ReportTargetType TargetType, Guid TargetId, string Action, string Reason, DateTimeOffset At);

internal static class ModerationRoutes
{
    public static RouteGroupBuilder Map(RouteGroupBuilder group)
    {
        group.MapGet("/moderation/queue", Queue)
            .WithName("GetModerationQueue")
            .WithTags("Moderation")
            .WithSummary("Get the moderator report queue, with priority targets first.")
            .Produces<ModerationQueueResponse>()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);
        group.MapGet("/moderation/summary", Summary)
            .WithName("GetModerationSummary")
            .WithTags("Moderation")
            .Produces<ModerationSummaryResponse>()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);
        group.MapPost("/moderation/incidents/{id:guid}/close", CloseIncident)
            .RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName("ModerateCloseIncident")
            .WithTags("Moderation")
            .Produces<ModerationActionResponse>()
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);
        group.MapPost("/moderation/events/{id:guid}/hide", HideEvent)
            .RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName("ModerateHideEvent")
            .WithTags("Moderation")
            .Produces<ModerationActionResponse>()
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);
        group.MapPost("/moderation/{target}/{id:guid}/dismiss", Dismiss)
            .RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName("ModerateDismissReports")
            .WithTags("Moderation")
            .Produces<ModerationActionResponse>()
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);
        group.MapPost("/moderation/comments/{id:guid}/hide", HideComment)
            .WithName("ModerateHideComment").WithTags("Moderation").RequireRateLimiting(RateLimitPolicies.Writes);
        group.MapGet("/moderation/users", ListUsers).AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.AdminReads)
            .WithName("ListModerationUsers").WithTags("Moderation")
            .ProducesProblem(400).ProducesProblem(401).ProducesProblem(404);
        group.MapGet("/moderation/suspended-users", SuspendedUsers)
            .WithName("GetSuspendedUsers").WithTags("Moderation");
        group.MapPost("/moderation/users/{id:guid}/suspend", Suspend)
            .WithName("SuspendUser").WithTags("Moderation").RequireRateLimiting(RateLimitPolicies.Writes);
        group.MapPost("/moderation/users/{id:guid}/unsuspend", Unsuspend)
            .WithName("UnsuspendUser").WithTags("Moderation").RequireRateLimiting(RateLimitPolicies.Writes);
        return group;
    }

    private static async Task<Results<Ok<ModerationQueueResponse>, ProblemHttpResult>> Queue(
        HappengoDbContext db, ViewerContext viewer, IClock clock, HttpContext context, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken cancellationToken,
        string status = "open", string? type = null, int limit = 50)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, cancellationToken)) return Problems.NotFoundModeration();
        if (status is not ("open" or "resolved") || type is not (null or "event" or "incident" or "comment" or "photo" or "user") || limit is < 1 or > 100)
            return Problems.InvalidModerationAction("Choose a supported status, target type, and limit.");

        context.Response.Headers.CacheControl = "no-store";
        var items = await QueueItems(db, userId, clock.GetCurrentInstant(), storage, loggerFactory, status, type, limit, cancellationToken);
        return TypedResults.Ok(new ModerationQueueResponse(items));
    }

    private static async Task<Results<Ok<ModerationSummaryResponse>, ProblemHttpResult>> Summary(
        HappengoDbContext db, ViewerContext viewer, IClock clock, HttpContext context, CancellationToken cancellationToken)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, cancellationToken)) return Problems.NotFoundModeration();

        context.Response.Headers.CacheControl = "no-store";
        var stats = await ReportAccess.StatsAsync(db, clock.GetCurrentInstant(), cancellationToken);
        return TypedResults.Ok(new ModerationSummaryResponse(stats.OpenItems, stats.PriorityItems,
            await UserDirectory.PendingVerificationRequestsAsync(db, cancellationToken)));
    }

    private static async Task<ModerationQueueItem[]> QueueItems(HappengoDbContext db, Guid moderator, Instant now, IEventPhotoStorage storage, ILoggerFactory loggerFactory, string status, string? type, int limit, CancellationToken cancellationToken)
    {
        var groups = await ReportAccess.ModerationQueueAsync(db, cancellationToken);
        var matches = type is null ? groups : groups.Where(row => row.TargetType.ToString().Equals(type, StringComparison.OrdinalIgnoreCase));
        var ordered = matches
            .OrderByDescending(row => row.ReportCount >= ReportAccess.PriorityThreshold)
            .ThenByDescending(row => status == "resolved" ? row.LatestResolvedAt ?? row.LatestReportedAt : row.LatestReportedAt).ToArray();
        if (ordered.Length == 0) return [];

        Guid[] Ids(ReportTargetType type) => ordered.Where(row => row.TargetType == type).Select(row => row.TargetId).ToArray();

        var comments = (await CommentAccess.ModerationSummariesAsync(db, Ids(ReportTargetType.Comment), cancellationToken)).ToDictionary(row => row.Id);
        var photos = (await EventPhotoAccess.ModerationSummariesAsync(db, Ids(ReportTargetType.Photo), cancellationToken)).ToDictionary(row => row.Id);
        var contextIds = ordered.Where(row => row.ContextEventId.HasValue).Select(row => row.ContextEventId!.Value);
        var events = (await EventAccess.GetModerationSummariesAsync(db,
            Ids(ReportTargetType.Event).Concat(comments.Values.Select(row => row.EventId)).Concat(photos.Values.Select(row => row.EventId)).Concat(contextIds).Distinct().ToArray(),
            cancellationToken)).ToDictionary(row => row.Id);
        var incidents = (await IncidentAccess.GetModerationSummariesAsync(db, Ids(ReportTargetType.Incident), now, cancellationToken))
            .ToDictionary(row => row.Id);
        var userIds = Ids(ReportTargetType.User).Concat(events.Values.Select(row => row.OwnerId).OfType<Guid>())
            .Concat(incidents.Values.Select(row => row.ReporterId)).Concat(comments.Values.Select(row => row.AuthorId)).Concat(photos.Values.Select(row => row.UploaderId)).Distinct().ToArray();
        var subjects = (await UserDirectory.ModerationSubjectsAsync(db, userIds, now, cancellationToken)).ToDictionary(row => row.UserId);

        var items = new List<ModerationQueueItem>();
        foreach (var row in ordered)
        {
            var eventSummary = row.TargetType == ReportTargetType.Event ? events.GetValueOrDefault(row.TargetId) : null;
            var incident = row.TargetType == ReportTargetType.Incident ? incidents.GetValueOrDefault(row.TargetId) : null;
            var comment = row.TargetType == ReportTargetType.Comment ? comments.GetValueOrDefault(row.TargetId) : null;
            var photo = row.TargetType == ReportTargetType.Photo ? photos.GetValueOrDefault(row.TargetId) : null;
            var subjectId = eventSummary?.OwnerId ?? incident?.ReporterId ?? comment?.AuthorId ?? photo?.UploaderId
                ?? (row.TargetType == ReportTargetType.User ? row.TargetId : Guid.Empty);
            if (!subjects.TryGetValue(subjectId, out var subject) && eventSummary is not { OwnerId: null }) continue;

            var source = eventSummary?.HiddenSource ?? comment?.HideSource ?? photo?.HideSource;
            var resolved = row.ReportCount == 0 || source == "moderator" || incident?.IsClosed == true;
            if (resolved != (status == "resolved")) continue;
            items.Add(new ModerationQueueItem(row.TargetType, row.TargetId,
                eventSummary?.Title, incident?.Category, eventSummary?.Description ?? incident?.Description,
                eventSummary?.Address ?? incident?.Address, row.ReportCount,
                !resolved && row.ReportCount >= ReportAccess.PriorityThreshold, row.LatestReportedAt.ToDateTimeOffset(),
                row.Reasons, resolved, source, row.TotalReportCount, source is not null, incident?.IsClosed == true, resolved ? "resolved" : "open",
                subject, comment?.EventId ?? photo?.EventId,
                (comment?.EventId ?? photo?.EventId) is Guid parentId ? events.GetValueOrDefault(parentId)?.Title : null,
                comment?.Body, comment?.CreatedAt.ToDateTimeOffset(), row.ContextEventId,
                row.ContextEventId is Guid eventId ? events.GetValueOrDefault(eventId)?.Title : null,
                [], null,
                photo is not null && events.TryGetValue(photo.EventId, out var hostEvent) && hostEvent.OwnerId is { } hostId
                    ? subjects.GetValueOrDefault(hostId)?.DisplayName : null));
        }
        var page = items.Take(limit).ToArray();
        var reportedUserIds = page.Where(row => row.TargetType == ReportTargetType.User).Select(row => row.TargetId).ToArray();
        var identities = await AvatarAccess.ForUsersAsync(db, reportedUserIds, moderator, now, storage, loggerFactory.CreateLogger("Happengo.Api.Identity"), cancellationToken);
        var deleted = await db.ModerationActions.AsNoTracking()
            .Where(row => row.ActorUserId.HasValue && reportedUserIds.Contains(row.ActorUserId.Value)
                && (row.Action == "delete_reported_comment" || row.Action == "delete_reported_photo"))
            .GroupBy(row => row.ActorUserId!.Value)
            .Select(group => new { Id = group.Key, Count = group.Count() }).ToDictionaryAsync(row => row.Id, row => row.Count, cancellationToken);
        var galleryIds = page.Where(row => row.TargetType == ReportTargetType.Event).Select(row => row.TargetId)
            .Concat(page.Where(row => row.TargetType == ReportTargetType.Photo).Select(row => row.EventId!.Value)).ToHashSet();
        var galleries = await EventPhotoAccess.ForEventsAsync(db,
            events.Values.Where(row => galleryIds.Contains(row.Id)).Select(row => new PhotoEventContext(row.Id, row.OwnerId, true)).ToArray(),
            null, now, false, storage, loggerFactory.CreateLogger("Happengo.Api.Moderation"), cancellationToken, moderator: true);
        return page.Select(row => row.TargetType switch
        {
            ReportTargetType.User => row with
            {
                Subject = row.Subject! with
                {
                    AvatarUrl = identities.GetValueOrDefault(row.TargetId)?.AvatarUrl,
                    ReportedDeletionCount = deleted.GetValueOrDefault(row.TargetId),
                },
            },
            ReportTargetType.Event => row with { Photos = galleries.GetValueOrDefault(row.TargetId)?.Photos ?? [] },
            ReportTargetType.Photo => row with { Photo = galleries.GetValueOrDefault(row.EventId!.Value)?.Photos.FirstOrDefault(photo => photo.Id == row.TargetId) },
            _ => row,
        }).ToArray();
    }

    private static async Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> CloseIncident(
        Guid id, ModerationActionRequest request, HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken cancellationToken)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, cancellationToken)) return Problems.NotFoundModeration();
        var reason = request.Reason?.Trim();
        if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500) return Problems.InvalidModerationAction("A reason of 1 to 500 characters is required.");
        if (!await IncidentAccess.ExistsAsync(db, id, cancellationToken)) return Problems.NotFoundIncident();

        var now = clock.GetCurrentInstant();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await ReportAccess.LockTargetAsync(db, ReportTargetType.Incident, id, cancellationToken);
        if (!await IncidentAccess.CloseByModeratorAsync(db, id, userId, now, cancellationToken))
            return Problems.ModerationConflict("The incident is no longer active.");
        ModerationAudit.Record(db, userId, "incident", id, "close_incident", reason, now);
        await ReportAccess.ResolveAsync(db, ReportTargetType.Incident, id, userId, "actioned", now, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Ok(new ModerationActionResponse(ReportTargetType.Incident, id, "close_incident", reason, now.ToDateTimeOffset()));
    }

    private static async Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> HideEvent(
        Guid id, ModerationActionRequest request, HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken cancellationToken)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, cancellationToken)) return Problems.NotFoundModeration();
        var reason = request.Reason?.Trim();
        if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500) return Problems.InvalidModerationAction("A reason of 1 to 500 characters is required.");
        if (!await EventAccess.ExistsAsync(db, id, cancellationToken)) return Problems.NotFoundEvent();

        var now = clock.GetCurrentInstant();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await ReportAccess.LockTargetAsync(db, ReportTargetType.Event, id, cancellationToken);
        if (!await EventAccess.HideAsync(db, id, now, reason, cancellationToken))
            return Problems.ModerationConflict("This event is already hidden.");
        ModerationAudit.Record(db, userId, "event", id, "hide_event", reason, now);
        await ReportAccess.ResolveAsync(db, ReportTargetType.Event, id, userId, "actioned", now, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Ok(new ModerationActionResponse(ReportTargetType.Event, id, "hide_event", reason, now.ToDateTimeOffset()));
    }

    private static async Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> Dismiss(
        string target, Guid id, ModerationActionRequest request, HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken cancellationToken)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, cancellationToken)) return Problems.NotFoundModeration();
        var reason = request.Reason?.Trim();
        if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500) return Problems.InvalidModerationAction("A reason of 1 to 500 characters is required.");
        var type = target switch
        {
            "events" => ReportTargetType.Event,
            "incidents" => ReportTargetType.Incident,
            "comments" => ReportTargetType.Comment,
            "photos" => ReportTargetType.Photo,
            "users" => ReportTargetType.User,
            _ => (ReportTargetType?)null,
        };
        if (type is null) return Problems.NotFoundModeration();

        var now = clock.GetCurrentInstant();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await ReportAccess.LockTargetAsync(db, type.Value, id, cancellationToken);
        var exists = type switch
        {
            ReportTargetType.Event => await EventAccess.ExistsAsync(db, id, cancellationToken),
            ReportTargetType.Incident => await IncidentAccess.ExistsAsync(db, id, cancellationToken),
            ReportTargetType.Comment => await CommentAccess.ExistsAsync(db, id, cancellationToken),
            ReportTargetType.Photo => await EventPhotoAccess.ExistsAsync(db, id, cancellationToken),
            _ => await UserDirectory.ExistsAsync(db, id, cancellationToken),
        };
        if (!exists) return Problems.NotFoundReportTarget();

        var resolved = await ReportAccess.ResolveAsync(db, type.Value, id, userId, "dismissed", now, cancellationToken);
        var restored = type switch
        {
            ReportTargetType.Event => await EventAccess.RestoreAsync(db, id, cancellationToken),
            ReportTargetType.Comment => await CommentAccess.RestoreAsync(db, id, cancellationToken),
            ReportTargetType.Photo => await EventPhotoAccess.RestoreAsync(db, id, cancellationToken),
            _ => false,
        };
        if (resolved == 0 && !restored) return Problems.ModerationConflict("There is nothing to dismiss or restore.");

        var targetType = type.Value.ToString().ToLowerInvariant();
        ModerationAudit.Record(db, userId, targetType, id, "dismiss_reports", reason, now);
        if (restored) ModerationAudit.Record(db, userId, targetType, id, $"restore_{targetType}", reason, now);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Ok(new ModerationActionResponse(type.Value, id, "dismiss_reports", reason, now.ToDateTimeOffset()));
    }

    private static async Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> HideComment(
        Guid id, ModerationActionRequest request, HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, ct)) return Problems.NotFoundModeration();
        var reason = request.Reason?.Trim();
        if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500) return Problems.InvalidModerationAction("A reason of 1 to 500 characters is required.");
        var now = clock.GetCurrentInstant();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await ReportAccess.LockTargetAsync(db, ReportTargetType.Comment, id, ct);
        if (!await CommentAccess.ExistsAsync(db, id, ct)) return Problems.NotFoundReportTarget();
        if (!await CommentAccess.HideAsync(db, id, now, reason, automatic: false, ct)) return Problems.ModerationConflict("The comment is already hidden.");
        await ReportAccess.ResolveAsync(db, ReportTargetType.Comment, id, userId, "actioned", now, ct);
        ModerationAudit.Record(db, userId, "comment", id, "hide_comment", reason, now);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return TypedResults.Ok(new ModerationActionResponse(ReportTargetType.Comment, id, "hide_comment", reason, now.ToDateTimeOffset()));
    }

    private static async Task<Results<Ok<ModerationUsersResponse>, ProblemHttpResult>> ListUsers(
        HappengoDbContext db, ViewerContext viewer, IClock clock, HttpContext context,
        IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct, string? query = null, int page = 1)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, ct)) return Problems.NotFoundModeration();
        const int pageSize = 50;
        query = query?.Trim() ?? "";
        if (query.Length > 100 || page < 1 || page > int.MaxValue / pageSize)
            return Problems.InvalidModerationAction("Provide a search of up to 100 characters and a positive page number.");

        context.Response.Headers.CacheControl = "no-store";
        var now = clock.GetCurrentInstant();
        var (total, rows) = await UserDirectory.ModeratorDirectoryAsync(db, query, (page - 1) * pageSize, pageSize, now, ct);
        var ids = rows.Select(row => row.Id).ToArray();
        var avatars = await AvatarAccess.ForUsersAsync(db, ids, userId, now, storage,
            loggerFactory.CreateLogger("Happengo.Api.Moderation"), ct);
        var counts = await EventAccess.HostedCountsAsync(db, ids, ct);
        return TypedResults.Ok(new ModerationUsersResponse(rows.Select(row =>
        {
            var avatar = avatars.GetValueOrDefault(row.Id);
            return new ModerationUser(row.Id, row.DisplayName, avatar?.AvatarUrl, avatar?.Verification,
                row.IsSuspended, row.CreatedAt, counts.GetValueOrDefault(row.Id), row.IsModerator);
        }).ToArray(), page, pageSize, total));
    }

    private static async Task<Results<Ok<IReadOnlyList<SuspendedUserResponse>>, ProblemHttpResult>> SuspendedUsers(
        HappengoDbContext db, ViewerContext viewer, IClock clock, HttpContext context, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, ct)) return Problems.NotFoundModeration();
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await UserDirectory.SuspendedUsersAsync(db, clock.GetCurrentInstant(), ct));
    }

    private static Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> Suspend(
        Guid id, SuspendUserRequest request, HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct) =>
        ChangeSuspension(id, request.Reason, request.Until, true, db, viewer, clock, ct, request.ContextTargetType, request.ContextTargetId);

    private static Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> Unsuspend(
        Guid id, ModerationActionRequest request, HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct) =>
        ChangeSuspension(id, request.Reason, null, false, db, viewer, clock, ct);

    private static async Task<Results<Ok<ModerationActionResponse>, ProblemHttpResult>> ChangeSuspension(
        Guid id, string? requestedReason, DateTimeOffset? until, bool suspend, HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct,
        ReportTargetType? contextType = null, Guid? contextId = null)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, ct)) return Problems.NotFoundModeration();
        var reason = requestedReason?.Trim();
        if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500) return Problems.InvalidModerationAction("A reason of 1 to 500 characters is required.");
        var now = clock.GetCurrentInstant();
        var expires = until is { } date ? Instant.FromDateTimeOffset(date) : (Instant?)null;
        if (expires is { } end && (end <= now || end > now + Duration.FromDays(365)))
            return Problems.InvalidModerationAction("A suspension expiry must be within the next 365 days.");

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await ReportAccess.LockTargetAsync(db, ReportTargetType.User, id, ct);
        if (contextType is ReportTargetType type && contextId is Guid targetId && type != ReportTargetType.User)
        {
            await ReportAccess.LockTargetAsync(db, type, targetId, ct);
            var subject = type switch
            {
                ReportTargetType.Event => await EventAccess.FindOwnerAsync(db, targetId, ct),
                ReportTargetType.Incident => (await IncidentAccess.GetModerationSummariesAsync(db, [targetId], now, ct)).SingleOrDefault()?.ReporterId,
                ReportTargetType.Comment => (await CommentAccess.ModerationSummariesAsync(db, [targetId], ct)).SingleOrDefault()?.AuthorId,
                ReportTargetType.Photo => (await EventPhotoAccess.ModerationSummariesAsync(db, [targetId], ct)).SingleOrDefault()?.UploaderId,
                _ => null,
            };
            if (subject != id) return Problems.NotFoundModeration();
            await ReportAccess.ResolveFirstAsync(db, type, targetId, userId, now, ct);
        }
        var result = await UserDirectory.ChangeSuspensionAsync(db, id, userId, now, suspend, expires, reason, ct);
        if (result == SuspensionResult.Missing) return Problems.NotFoundModeration();
        if (result == SuspensionResult.Conflict) return Problems.ModerationConflict("The user cannot change to the requested suspension state.");
        if (suspend) await ReportAccess.ResolveAsync(db, ReportTargetType.User, id, userId, "actioned", now, ct);
        var action = suspend ? "suspend_user" : "unsuspend_user";
        ModerationAudit.Record(db, userId, "user", id, action, reason, now);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return TypedResults.Ok(new ModerationActionResponse(ReportTargetType.User, id, action, reason, now.ToDateTimeOffset()));
    }

    private static Task<bool> IsModeratorAsync(HappengoDbContext db, Guid userId, CancellationToken cancellationToken) =>
        UserDirectory.IsModeratorAsync(db, userId, cancellationToken);
}
