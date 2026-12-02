using System.Net;
using Happengo.Api.Comments;
using Happengo.Api.Events;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Moderation;
using Happengo.Api.Reports;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;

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
}
