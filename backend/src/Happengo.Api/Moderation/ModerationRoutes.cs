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

internal sealed record ModerationActionRequest(string? Reason);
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
    int TotalReportCount);
internal sealed record ModerationSummaryResponse(int OpenItems, int PriorityItems);
internal sealed record ModerationQueueResponse(IReadOnlyList<ModerationQueueItem> Items);
internal sealed record ModerationActionResponse(ReportTargetType TargetType, Guid TargetId, string Action, string Reason, DateTimeOffset At);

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
        return group;
    }

    private static async Task<Results<Ok<ModerationQueueResponse>, ProblemHttpResult>> Queue(
        HappengoDbContext db, ViewerContext viewer, IClock clock, HttpContext context, CancellationToken cancellationToken,
        string status = "open", string? type = null, int limit = 50)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, cancellationToken)) return Problems.NotFoundModeration();
        if (status is not ("open" or "resolved") || type is not (null or "event" or "incident") || limit is < 1 or > 100)
            return Problems.InvalidModerationAction("Choose a supported status, target type, and limit.");

        context.Response.Headers.CacheControl = "no-store";
        var items = await QueueItems(db, clock.GetCurrentInstant(), cancellationToken);
        return TypedResults.Ok(new ModerationQueueResponse(items.Where(row => row.Resolved == (status == "resolved")
                && (type == null || string.Equals(row.TargetType.ToString(), type, StringComparison.OrdinalIgnoreCase)))
            .Take(limit).ToArray()));
    }

    private static async Task<Results<Ok<ModerationSummaryResponse>, ProblemHttpResult>> Summary(
        HappengoDbContext db, ViewerContext viewer, IClock clock, HttpContext context, CancellationToken cancellationToken)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await IsModeratorAsync(db, userId, cancellationToken)) return Problems.NotFoundModeration();

        context.Response.Headers.CacheControl = "no-store";
        var items = await QueueItems(db, clock.GetCurrentInstant(), cancellationToken);
        return TypedResults.Ok(new ModerationSummaryResponse(items.Count(item => !item.Resolved),
            items.Count(item => !item.Resolved && item.PriorityReview)));
    }

    private static async Task<ModerationQueueItem[]> QueueItems(HappengoDbContext db, Instant now, CancellationToken cancellationToken)
    {
        var groups = await ReportAccess.ModerationQueueAsync(db, cancellationToken);
        var ordered = groups
            .OrderByDescending(row => row.ReportCount >= ReportAccess.PriorityThreshold)
            .ThenByDescending(row => row.LatestReportedAt).ToArray();
        if (ordered.Length == 0) return [];

        var eventIds = ordered.Where(row => row.TargetType == ReportTargetType.Event).Select(row => row.TargetId).ToArray();
        var incidentIds = ordered.Where(row => row.TargetType == ReportTargetType.Incident).Select(row => row.TargetId).ToArray();
        var events = await EventAccess.GetModerationSummariesAsync(db, eventIds, cancellationToken);
        var incidents = await IncidentAccess.GetModerationSummariesAsync(db, incidentIds, now, cancellationToken);
        var eventsById = events.ToDictionary(row => row.Id);
        var incidentsById = incidents.ToDictionary(row => row.Id);
        return ordered.Where(row => row.TargetType == ReportTargetType.Event
            ? eventsById.ContainsKey(row.TargetId)
            : incidentsById.ContainsKey(row.TargetId)).Select(row =>
        {
            string? title = null;
            IncidentCategory? category = null;
            string? description = null;
            string? address = null;
            if (row.TargetType == ReportTargetType.Event && eventsById.TryGetValue(row.TargetId, out var eventSummary))
            {
                title = eventSummary.Title;
                description = eventSummary.Description;
                address = eventSummary.Address;
            }
            else if (row.TargetType == ReportTargetType.Incident && incidentsById.TryGetValue(row.TargetId, out var incidentSummary))
            {
                category = incidentSummary.Category;
                description = incidentSummary.Description;
                address = incidentSummary.Address;
            }
            return new ModerationQueueItem(
                row.TargetType, row.TargetId, title, category, description, address, row.ReportCount, row.ReportCount >= ReportAccess.PriorityThreshold,
                row.LatestReportedAt.ToDateTimeOffset(), row.Reasons, row.ReportCount == 0, eventsById.GetValueOrDefault(row.TargetId)?.HiddenSource, row.TotalReportCount);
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
            _ => (ReportTargetType?)null,
        };
        if (type is null) return Problems.NotFoundModeration();

        var now = clock.GetCurrentInstant();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await ReportAccess.LockTargetAsync(db, type.Value, id, cancellationToken);
        var exists = type == ReportTargetType.Event
            ? await EventAccess.ExistsAsync(db, id, cancellationToken)
            : await IncidentAccess.ExistsAsync(db, id, cancellationToken);
        if (!exists) return Problems.NotFoundReportTarget();

        var resolved = await ReportAccess.ResolveAsync(db, type.Value, id, userId, "dismissed", now, cancellationToken);
        var restored = type == ReportTargetType.Event && await EventAccess.RestoreAsync(db, id, cancellationToken);
        if (resolved == 0 && !restored) return Problems.ModerationConflict("There is nothing to dismiss or restore.");

        var targetType = type == ReportTargetType.Event ? "event" : "incident";
        ModerationAudit.Record(db, userId, targetType, id, "dismiss_reports", reason, now);
        if (restored) ModerationAudit.Record(db, userId, targetType, id, "restore_event", reason, now);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Ok(new ModerationActionResponse(type.Value, id, "dismiss_reports", reason, now.ToDateTimeOffset()));
    }

    private static Task<bool> IsModeratorAsync(HappengoDbContext db, Guid userId, CancellationToken cancellationToken) =>
        UserDirectory.IsModeratorAsync(db, userId, cancellationToken);
}
