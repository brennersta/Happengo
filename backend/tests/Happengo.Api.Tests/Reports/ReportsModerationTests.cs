using System.Net;
using Happengo.Api.Events;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Moderation;
using Happengo.Api.Reports;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;

namespace Happengo.Api.Tests.Reports;

public sealed class ReportsModerationTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Reports_are_unique_and_three_reporters_hide_the_event_until_dismissed()
    {
        await factory.ResetAsync();
        var client = factory.CreateClient();
        var anonymous = await client.SendAsync(ApiJson.Post("/v1/reports", new { }, subject: null));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        var created = await client.SendAsync(ApiJson.Post("/v1/events", EventRequest("Reported event"), "event-owner"));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var eventId = (await created.Content.Read<EventResponse>())!.Id;

        var first = await client.SendAsync(ApiJson.Post("/v1/reports", new CreateReportRequest(ReportTargetType.Event, eventId, ReportReason.SpamScam), "reporter-one"));
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        var duplicate = await client.SendAsync(ApiJson.Post("/v1/reports", new CreateReportRequest(ReportTargetType.Event, eventId, ReportReason.InappropriateContent), "reporter-one"));
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        foreach (var subject in new[] { "reporter-two", "reporter-three" })
        {
            var response = await client.SendAsync(ApiJson.Post("/v1/reports", new CreateReportRequest(ReportTargetType.Event, eventId, ReportReason.FakeMisleading), subject));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        }

        var body = await first.Content.ReadAsStringAsync();
        Assert.Contains("\"priorityReview\":false", body, StringComparison.OrdinalIgnoreCase);
        var moderatorClient = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator")).CreateClient();
        var flaggedQueue = await moderatorClient.SendAsync(ApiJson.Get("/v1/moderation/queue", "moderator"));
        Assert.Equal(HttpStatusCode.OK, flaggedQueue.StatusCode);
        var queueBody = await flaggedQueue.Content.ReadAsStringAsync();
        Assert.Contains("\"priorityReview\":true", queueBody, StringComparison.OrdinalIgnoreCase);
        using var hidden = await client.SendAsync(ApiJson.Get($"/v1/events/{eventId}", "another-user"));
        Assert.Equal(HttpStatusCode.NotFound, hidden.StatusCode);
        var audit = await factory.WithDb(db => db.ModerationActions.SingleAsync());
        Assert.Null(audit.ActorUserId);
        Assert.Equal("auto_hide_event", audit.Action);

        using var dismissed = await moderatorClient.SendAsync(ApiJson.Post(
            $"/v1/moderation/events/{eventId}/dismiss", new ModerationActionRequest("Reports reviewed"), "moderator"));
        Assert.Equal(HttpStatusCode.OK, dismissed.StatusCode);
        using var visible = await client.SendAsync(ApiJson.Get($"/v1/events/{eventId}", "another-user"));
        Assert.Equal(HttpStatusCode.OK, visible.StatusCode);
        using var refiled = await client.SendAsync(ApiJson.Post("/v1/reports",
            new CreateReportRequest(ReportTargetType.Event, eventId, ReportReason.SpamScam), "reporter-one"));
        Assert.Equal(HttpStatusCode.Conflict, refiled.StatusCode);
    }

    [Fact]
    public async Task Moderator_hides_event_for_everyone_except_owner_and_writes_audit_row()
    {
        await factory.ResetAsync();
        var client = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator")).CreateClient();
        var created = await client.SendAsync(ApiJson.Post("/v1/events", EventRequest("Moderated event"), "event-owner"));
        var eventId = (await created.Content.Read<EventResponse>())!.Id;
        foreach (var subject in new[] { "reporter-one", "reporter-two", "reporter-three" })
        {
            var report = await client.SendAsync(ApiJson.Post("/v1/reports", new CreateReportRequest(ReportTargetType.Event, eventId, ReportReason.HarassmentUnsafe), subject));
            Assert.Equal(HttpStatusCode.Created, report.StatusCode);
        }

        var anonymous = await client.SendAsync(ApiJson.Get("/v1/moderation/queue"));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        var nonModerator = await client.SendAsync(ApiJson.Get("/v1/moderation/queue", "not-a-moderator"));
        Assert.Equal(HttpStatusCode.NotFound, nonModerator.StatusCode);

        var queue = await client.SendAsync(ApiJson.Get("/v1/moderation/queue", "moderator"));
        Assert.Equal(HttpStatusCode.OK, queue.StatusCode);
        var queueBody = await queue.Content.ReadAsStringAsync();
        Assert.Contains("\"priorityReview\":true", queueBody, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("\"reportCount\":3", queueBody, StringComparison.OrdinalIgnoreCase);

        var hide = await client.SendAsync(ApiJson.Post($"/v1/moderation/events/{eventId}/hide", new ModerationActionRequest("Confirmed spam"), "moderator"));
        Assert.Equal(HttpStatusCode.OK, hide.StatusCode);
        var visibleToOwner = await client.SendAsync(ApiJson.Get($"/v1/events/{eventId}", "event-owner"));
        Assert.Equal(HttpStatusCode.OK, visibleToOwner.StatusCode);
        using var ownerMap = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}", "event-owner"));
        Assert.Equal(HttpStatusCode.OK, ownerMap.StatusCode);
        Assert.DoesNotContain((await ownerMap.Content.Read<EventMapResponse>())!.Items, item => item.Id == eventId);
        var hiddenForOthers = await client.SendAsync(ApiJson.Get($"/v1/events/{eventId}", "another-user"));
        Assert.Equal(HttpStatusCode.NotFound, hiddenForOthers.StatusCode);
        var auditCount = await factory.WithDb(db => db.ModerationActions.CountAsync());
        Assert.Equal(2, auditCount);
    }

    [Fact]
    public async Task Owner_cannot_report_their_event()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        using var created = await client.SendAsync(ApiJson.Post("/v1/events", EventRequest("Own event"), "event-owner"));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var id = (await created.Content.Read<EventResponse>())!.Id;
        using var response = await client.SendAsync(ApiJson.Post("/v1/reports",
            new CreateReportRequest(ReportTargetType.Event, id, ReportReason.SpamScam), "event-owner"));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Contains("own_content", await response.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Sixth_report_in_twenty_four_hours_is_rate_limited()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        for (var index = 0; index < 6; index++)
        {
            using var created = await client.SendAsync(ApiJson.Post("/v1/events", EventRequest($"Report target {index}"), "event-owner"));
            Assert.Equal(HttpStatusCode.Created, created.StatusCode);
            var id = (await created.Content.Read<EventResponse>())!.Id;
            using var report = await client.SendAsync(ApiJson.Post("/v1/reports",
                new CreateReportRequest(ReportTargetType.Event, id, ReportReason.SpamScam), "reporter"));
            Assert.Equal(index < 5 ? HttpStatusCode.Created : HttpStatusCode.TooManyRequests, report.StatusCode);
            if (index == 5)
            {
                Assert.Contains("report_rate_limited", await report.Content.ReadAsStringAsync(), StringComparison.Ordinal);
            }
        }
    }

    private static CreateEventRequest EventRequest(string title) => new()
    {
        Title = title,
        Description = "Event description",
        StartAt = TestData.Now.ToDateTimeOffset().AddHours(1),
        EndAt = TestData.Now.ToDateTimeOffset().AddHours(2),
        TimeZoneId = "Europe/Tallinn",
        Address = "Tallinn",
        Longitude = 24.75,
        Latitude = 59.43,
        Tags = [EventTag.Music],
        Visibility = EventVisibility.Public,
        ApprovalMode = ApprovalMode.Open,
        InvitedFriendTags = [],
    };
}
