using System.Net;
using Happengo.Api.Comments;
using Happengo.Api.Events;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Moderation;
using Happengo.Api.Reports;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;

namespace Happengo.Api.Tests.Comments;

public sealed class CommentModerationTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Three_reports_hide_a_comment_and_dismissal_restores_visibility()
    {
        await factory.ResetAsync();
        using var moderatorHost = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = moderatorHost.CreateClient();
        using var created = await client.SendAsync(ApiJson.Post("/v1/events", new CreateEventRequest
        {
            Title = "Event with a comment",
            StartAt = TestData.Now.ToDateTimeOffset().AddHours(1),
            EndAt = TestData.Now.ToDateTimeOffset().AddHours(2),
            Address = "Tallinn",
            Longitude = 24.75,
            Latitude = 59.43,
            TimeZoneId = "Europe/Tallinn",
            Visibility = EventVisibility.Public,
            ApprovalMode = ApprovalMode.Open,
            Tags = [EventTag.Music],
        }, "host"));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var id = (await created.Content.Read<EventResponse>())!.Id;
        var path = $"/v1/events/{id}/comments";
        using var posted = await client.SendAsync(ApiJson.Post(path, new CreateCommentRequest("Example"), "host"));
        Assert.Equal(HttpStatusCode.Created, posted.StatusCode);
        var comment = (await posted.Content.Read<CommentResponse>())!;

        using var selfReport = await client.SendAsync(ApiJson.Post("/v1/reports",
            new CreateReportRequest(ReportTargetType.Comment, comment.Id, ReportReason.SpamScam), "host"));
        Assert.Equal(HttpStatusCode.Forbidden, selfReport.StatusCode);
        for (var reporter = 0; reporter < 3; reporter++)
        {
            using var report = await client.SendAsync(ApiJson.Post("/v1/reports",
                new CreateReportRequest(ReportTargetType.Comment, comment.Id, ReportReason.SpamScam), $"comment-reader-{reporter}"));
            Assert.Equal(HttpStatusCode.Created, report.StatusCode);
        }

        Assert.Empty(await Comments("stranger"));
        Assert.Equal(ModerationState.UnderReview, Assert.Single(await Comments("host")).ModerationState);
        using var dismiss = await client.SendAsync(ApiJson.Post($"/v1/moderation/comments/{comment.Id}/dismiss",
            new ModerationActionRequest("Restored after review"), "moderator"));
        Assert.Equal(HttpStatusCode.OK, dismiss.StatusCode);
        Assert.Equal(ModerationState.None, Assert.Single(await Comments("stranger")).ModerationState);

        using var off = await client.SendAsync(ApiJson.Put($"/v1/events/{id}/settings", new UpdateEventSettingsRequest(true, false), "host"));
        Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        Assert.Empty(await Comments("stranger"));
        Assert.Single(await Comments("host"));
        using var denied = await client.SendAsync(ApiJson.Post(path, new CreateCommentRequest("Blocked by host settings"), "host"));
        Assert.Equal(HttpStatusCode.Conflict, denied.StatusCode);
        Assert.Contains("comments_disabled", await denied.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        async Task<IReadOnlyList<CommentResponse>> Comments(string reader)
        {
            using var response = await client.SendAsync(ApiJson.Get(path, reader));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.Read<CommentPage>())!.Items;
        }
    }
    [Fact]
    public async Task Author_deletion_resolves_open_reports_and_records_one_audit()
    {
        await factory.ResetAsync();
        using var moderatorHost = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = moderatorHost.CreateClient();
        using var created = await client.SendAsync(ApiJson.Post("/v1/events", new CreateEventRequest
        {
            Title = "Event with a reported comment",
            StartAt = TestData.Now.ToDateTimeOffset().AddHours(1),
            EndAt = TestData.Now.ToDateTimeOffset().AddHours(2),
            Address = "Tallinn",
            Longitude = 24.75,
            Latitude = 59.43,
            TimeZoneId = "Europe/Tallinn",
            Visibility = EventVisibility.Public,
            ApprovalMode = ApprovalMode.Open,
            Tags = [EventTag.Music],
        }, "host"));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var eventId = (await created.Content.Read<EventResponse>())!.Id;
        var path = $"/v1/events/{eventId}/comments";
        using var posted = await client.SendAsync(ApiJson.Post(path, new CreateCommentRequest("Example body"), "host"));
        var comment = (await posted.Content.Read<CommentResponse>())!;
        foreach (var reader in new[] { "reader-one", "reader-two" })
        {
            using var report = await client.SendAsync(ApiJson.Post("/v1/reports",
                new CreateReportRequest(ReportTargetType.Comment, comment.Id, ReportReason.SpamScam), reader));
            Assert.Equal(HttpStatusCode.Created, report.StatusCode);
        }

        using var deleted = await client.SendAsync(ApiJson.Delete($"{path}/{comment.Id}", "host"));
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        var audit = await factory.WithDb(db => db.ModerationActions.SingleAsync(row => row.TargetId == comment.Id));
        Assert.Equal("delete_reported_comment", audit.Action);
        Assert.Equal(comment.AuthorUserId, audit.ActorUserId);
        Assert.Equal("Deleted by author: Example body", audit.Reason);
        var reports = await factory.WithDb(db => db.Reports.Where(row => row.TargetId == comment.Id).ToArrayAsync());
        Assert.Equal(2, reports.Length);
        Assert.All(reports, row =>
        {
            Assert.NotNull(row.ResolvedAt);
            Assert.Equal("actioned", row.Resolution);
            Assert.Equal(comment.AuthorUserId, row.ResolvedBy);
        });

        using var summary = await client.SendAsync(ApiJson.Get("/v1/moderation/summary", "moderator"));
        Assert.Equal(HttpStatusCode.OK, summary.StatusCode);
        Assert.Contains("\"openItems\":0", await summary.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        using var queue = await client.SendAsync(ApiJson.Get("/v1/moderation/queue", "moderator"));
        Assert.Equal(HttpStatusCode.OK, queue.StatusCode);
        Assert.DoesNotContain(comment.Id.ToString(), await queue.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        using var replacement = await client.SendAsync(ApiJson.Post(path, new CreateCommentRequest("Replacement"), "host"));
        Assert.Equal(HttpStatusCode.Created, replacement.StatusCode);
    }

}
