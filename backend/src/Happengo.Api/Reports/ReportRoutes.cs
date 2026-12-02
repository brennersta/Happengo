using Happengo.Api.Events;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Incidents;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NodaTime;
using Happengo.Api.Moderation;

namespace Happengo.Api.Reports;

public sealed record CreateReportRequest(ReportTargetType TargetType, Guid TargetId, ReportReason Reason, string? ShareToken = null);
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
            .WithSummary("Report an event or incident for moderator review.")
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

        var now = clock.GetCurrentInstant();
        Guid? ownerId;
        if (request.TargetType == ReportTargetType.Event)
        {
            var target = await EventAccess.FindReadableAsync(db, request.TargetId, viewer.Viewer, now, request.ShareToken, cancellationToken);
            ownerId = target is { CancelledAt: null } ? target.OwnerId : null;
        }
        else
        {
            ownerId = await IncidentAccess.FindReportableOwnerAsync(db, request.TargetId, now, cancellationToken);
        }

        if (ownerId is null) return Problems.NotFoundReportTarget();
        if (ownerId == reporterId) return Problems.OwnContent();

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var reporterLock = $"reporter:{reporterId:N}";
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({reporterLock}, 0))", cancellationToken);
        var cutoff = now - Duration.FromHours(24);
        var dailyLimit = configuration.GetValue("Moderation:MaxReportsPerUserPerDay", 5);
        if (await db.Reports.CountAsync(row => row.ReporterUserId == reporterId && row.CreatedAt >= cutoff, cancellationToken) >= dailyLimit)
            return Problems.ReportRateLimited();

        await ReportAccess.LockTargetAsync(db, request.TargetType, request.TargetId, cancellationToken);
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
            CreatedAt = now,
        });
        await db.SaveChangesAsync(cancellationToken);
        var reportCount = await db.Reports.CountAsync(row => row.TargetType == request.TargetType && row.TargetId == request.TargetId && row.ResolvedAt == null, cancellationToken);
        if (request.TargetType == ReportTargetType.Event && reportCount >= ReportAccess.PriorityThreshold)
        {
            const string reason = "Auto-hidden after 3 reports";
            if (await EventAccess.HideAsync(db, request.TargetId, now, reason, cancellationToken, automatic: true))
            {
                ModerationAudit.Record(db, null, "event", request.TargetId, "auto_hide_event", reason, now);
                await db.SaveChangesAsync(cancellationToken);
            }
        }
        await transaction.CommitAsync(cancellationToken);
        var response = new ReportResponse(request.TargetType, request.TargetId, request.Reason, now.ToDateTimeOffset(), reportCount, reportCount >= ReportAccess.PriorityThreshold);
        return TypedResults.Created((string?)null, response);
    }
}
