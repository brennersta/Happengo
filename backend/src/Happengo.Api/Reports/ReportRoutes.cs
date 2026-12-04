using Happengo.Api.Events;
using Happengo.Api.Comments;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Incidents;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NodaTime;
using Happengo.Api.Moderation;
using Happengo.Api.Media;

namespace Happengo.Api.Reports;

public sealed record CreateReportRequest(ReportTargetType TargetType, Guid TargetId, ReportReason Reason, string? ShareToken = null, Guid? ContextEventId = null);
public sealed record ReportResponse(ReportTargetType TargetType, Guid TargetId, ReportReason Reason, DateTimeOffset CreatedAt, int ReportCount, bool PriorityReview);

internal static class ReportRoutes
{
    public static RouteGroupBuilder Map(RouteGroupBuilder group)
    {
        group.MapPost("/reports", Create)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName("CreateReport")
            .WithTags("Reports")
            .WithSummary("Report visible content or a user in an event context for moderator review.")
            .Produces<ReportResponse>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status429TooManyRequests);
        return group;
    }

    private static async Task<Results<Created<ReportResponse>, ProblemHttpResult>> Create(
        CreateReportRequest request,
        HappengoDbContext db,
        ViewerContext viewer,
        IClock clock,
        IConfiguration configuration,
        CancellationToken cancellationToken)
    {
        if (viewer.Viewer.UserId is not Guid reporterId)
            return Problems.Unauthorized("A signed-in user is required to submit a report.");
        if (!Enum.IsDefined(request.TargetType) || !Enum.IsDefined(request.Reason) || request.TargetId == Guid.Empty)
            return Problems.InvalidReport("Choose a supported target type, target id, and reason.");

        if (request.TargetType == ReportTargetType.User && (request.ContextEventId is null || request.ContextEventId == Guid.Empty))
            return Problems.InvalidReport("An event context is required when reporting a user.");

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var reporterLock = $"reporter:{reporterId:N}";
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({reporterLock}, 0))", cancellationToken);
        await ReportAccess.LockTargetAsync(db, request.TargetType, request.TargetId, cancellationToken);
        var now = clock.GetCurrentInstant();
        Guid? ownerId;
        if (request.TargetType == ReportTargetType.Event)
        {
            var target = await EventAccess.FindReadableAsync(db, request.TargetId, viewer.Viewer, now, request.ShareToken, cancellationToken);
            if (target is null || target.CancelledAt is not null) return Problems.NotFoundReportTarget();
            ownerId = target.OwnerId;
        }
        else if (request.TargetType == ReportTargetType.User)
        {
            var contextId = request.ContextEventId!.Value;
            var context = await EventAccess.FindReadableAsync(db, contextId, viewer.Viewer, now, request.ShareToken, cancellationToken);
            ownerId = context is not null && (context.OwnerId == request.TargetId
                || ((context.CommentsEnabled || context.OwnerId == reporterId) && await CommentAccess.IsVisibleAuthorAsync(db, contextId, request.TargetId, reporterId, now, cancellationToken))
                || await EventPhotoAccess.IsVisibleUploaderAsync(db, contextId, request.TargetId, reporterId, context.OwnerId, context.PhotosEnabled, now, cancellationToken))
                ? request.TargetId
                : null;
        }
        else
        {
            ownerId = request.TargetType switch
            {
                ReportTargetType.Comment => await CommentAccess.FindReportableAuthorAsync(db, request.TargetId, viewer.Viewer, now, request.ShareToken, cancellationToken),
                ReportTargetType.Photo => await EventPhotoAccess.FindReportableUploaderAsync(db, request.TargetId, viewer.Viewer, now, request.ShareToken, cancellationToken),
                _ => await IncidentAccess.FindReportableOwnerAsync(db, request.TargetId, now, cancellationToken),
            };
        }

        if (ownerId is null && request.TargetType != ReportTargetType.Event) return Problems.NotFoundReportTarget();
        if (ownerId == reporterId) return Problems.OwnContent();

        var cutoff = now - Duration.FromHours(24);
        var dailyLimit = configuration.GetValue("Moderation:MaxReportsPerUserPerDay", 5);
        if (await db.Reports.CountAsync(row => row.ReporterUserId == reporterId && row.CreatedAt >= cutoff, cancellationToken) >= dailyLimit)
            return Problems.ReportRateLimited();

        if (await db.Reports.AnyAsync(row => row.ReporterUserId == reporterId
            && row.TargetType == request.TargetType && row.TargetId == request.TargetId, cancellationToken))
            return Problems.ReportConflict();

        db.Reports.Add(new Report
        {
            Id = Guid.NewGuid(),
            ReporterUserId = reporterId,
            TargetType = request.TargetType,
            TargetId = request.TargetId,
            Reason = request.Reason,
            ContextEventId = request.TargetType == ReportTargetType.User ? request.ContextEventId : null,
            CreatedAt = now,
        });
        await db.SaveChangesAsync(cancellationToken);
        var reportCount = await db.Reports.CountAsync(row => row.TargetType == request.TargetType && row.TargetId == request.TargetId && row.ResolvedAt == null, cancellationToken);
        if (reportCount >= ReportAccess.PriorityThreshold)
        {
            var reason = $"Auto-hidden after {ReportAccess.PriorityThreshold} reports";
            var hidden = request.TargetType switch
            {
                ReportTargetType.Event => await EventAccess.HideAsync(db, request.TargetId, now, reason, cancellationToken, automatic: true),
                ReportTargetType.Comment => await CommentAccess.HideAsync(db, request.TargetId, now, reason, automatic: true, cancellationToken),
                ReportTargetType.Photo => await EventPhotoAccess.HideAsync(db, request.TargetId, now, reason, cancellationToken),
                _ => false,
            };
            if (hidden)
            {
                var target = ReportConfiguration.TargetTypeToStored(request.TargetType);
                ModerationAudit.Record(db, null, target, request.TargetId, $"auto_hide_{target}", reason, now);
                await db.SaveChangesAsync(cancellationToken);
            }
        }
        await transaction.CommitAsync(cancellationToken);
        var response = new ReportResponse(request.TargetType, request.TargetId, request.Reason, now.ToDateTimeOffset(), reportCount, reportCount >= ReportAccess.PriorityThreshold);
        return TypedResults.Created((string?)null, response);
    }
}
