using Happengo.Api.Attendance;
using Happengo.Api.Comments;
using Happengo.Api.Events;
using Happengo.Api.Events.Views;
using Happengo.Api.Identity;
using Happengo.Api.Incidents;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Interest;
using Happengo.Api.Media;
using Happengo.Api.Reports;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Admin;

public sealed record AdminStatsResponse(DateTimeOffset GeneratedAt, UserStats Users, UserActivityStats ActiveUsers,
    AdminEventStats Events, EngagementStats Engagement, IncidentStats Incidents, ReportStats Reports,
    IReadOnlyList<ImportedEventCoverage> ImportedCoverage);
public sealed record ImportedEventCoverage(string Source, string? Organiser, int Events, int PreviewOpens, int PageViews, int Attendances, int Interests);
public sealed record AdminEventStats(int Total, int ActiveNow, int Cancelled, int Hidden, IReadOnlyList<EventDayCount> CreatedPerDay,
    IReadOnlyList<EventTagCount> ByTag, VisibilityStats ByVisibility, DurationStats Duration, int WithPhotos, int PhotosTotal,
    int PhotosHidden, int PhotosByAttendees, int PhotosDisabled, int CommentsDisabled);
public sealed record EngagementStats(int Attendances, int Interests, int Comments, decimal AvgAttendancePerEvent, decimal AvgInterestPerEvent);

internal static class AdminRoutes
{
    internal static void Map(RouteGroupBuilder group)
    {
        group.MapGet("/admin/stats", Get)
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicies.AdminReads)
            .WithName("GetAdminStats").WithTags("Admin")
            .ProducesProblem(401).ProducesProblem(404).ProducesProblem(429);
    }

    private static async Task<Results<Ok<AdminStatsResponse>, ProblemHttpResult>> Get(
        HttpContext context, HappengoDbContext db, ViewerContext viewer, IClock clock, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await UserDirectory.IsModeratorAsync(db, userId, ct)) return Problems.NotFoundModeration();
        context.Response.Headers.CacheControl = "no-store";
        var now = clock.GetCurrentInstant();

        var users = await UserDirectory.StatsAsync(db, now, ct);
        var events = await EventStatistics.ReadAsync(db, now, ct);
        var photos = await EventPhotoAccess.StatsAsync(db, ct);
        var attending = await AttendanceAccess.CountAttendingAsync(db, ct);
        var interested = await InterestAccess.CountAsync(db, ct);
        var comments = await CommentAccess.CountAsync(db, ct);
        var incidents = await IncidentAccess.StatsAsync(db, now, ct);
        var reports = await ReportAccess.StatsAsync(db, now, ct);
        var importedCoverage = await ReadImportedCoverageAsync(db, ct);
        return TypedResults.Ok(new AdminStatsResponse(now.ToDateTimeOffset(), users.Users, users.Activity,
            new AdminEventStats(events.Total, events.ActiveNow, events.Cancelled, events.Hidden, events.CreatedPerDay,
                events.ByTag, events.ByVisibility, events.Duration, photos.WithPhotos, photos.Total,
                photos.Hidden, photos.ByAttendees, events.PhotosDisabled, events.CommentsDisabled),
            new EngagementStats(attending, interested, comments, Average(attending, events.Total), Average(interested, events.Total)),
            incidents, reports, importedCoverage));
    }

    private static async Task<IReadOnlyList<ImportedEventCoverage>> ReadImportedCoverageAsync(HappengoDbContext db, CancellationToken ct)
    {
        var views = db.Set<EventView>();
        var attending = AttendanceAccess.AttendingEventIds(db);
        var events = await db.Events
            .Where(item => item.Imported && item.PublishState == "published" && item.SourceName != null)
            .Select(item => new
            {
                Source = item.SourceName!,
                Organiser = item.OrganiserName,
                PreviewOpens = views.Count(view => view.EventId == item.Id && view.Kind == EventView.Preview),
                PageViews = views.Count(view => view.EventId == item.Id && view.Kind == EventView.Page),
                Attendances = attending.Count(eventId => eventId == item.Id),
                Interests = db.EventInterests.Count(interest => interest.EventId == item.Id),
            })
            .ToArrayAsync(ct);

        return events.GroupBy(item => (item.Source, item.Organiser))
            .Select(group => new ImportedEventCoverage(group.Key.Source, group.Key.Organiser, group.Count(),
                group.Sum(item => item.PreviewOpens), group.Sum(item => item.PageViews),
                group.Sum(item => item.Attendances), group.Sum(item => item.Interests)))
            .OrderBy(item => item.Source, StringComparer.OrdinalIgnoreCase)
            .ThenBy(item => item.Organiser, StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }

    private static decimal Average(int count, int events) => events == 0 ? 0 : decimal.Round((decimal)count / events, 2);
}
