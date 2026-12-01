using System.Net;
using Happengo.Api.Comments;
using Happengo.Api.Events;
using Happengo.Api.Tests.Support;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Tests.Events;

public sealed class CommentTimingTests
{
    [Theory]
    [InlineData(-1, CommentPhase.Before)]
    [InlineData(0, CommentPhase.During)]
    [InlineData(10, CommentPhase.After)]
    public void Uses_half_open_time_window(long ticks, CommentPhase expected)
    {
        var start = TestData.Now;
        Assert.Equal(expected, CommentTiming.At(start + Duration.FromTicks(ticks), start, start + Duration.FromTicks(10)));
    }
}

public sealed class EventCommentTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Posting_requires_attendance_and_cancelling_attendance_preserves_existing_comments()
    {
        await factory.ResetAsync();
        var id = await SeedAsync();
        using var client = factory.CreateClient();
        var path = PathFor(id);

        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(client, path, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(client, path, "reader")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(ApiJson.Post($"/v1/events/{id}/attendance", new { }, "guest"))).StatusCode);
        var guest = await ReadCreatedAsync(await PostAsync(client, path, "guest", "  Hello  "));
        Assert.Equal("Hello", guest.Body);
        Assert.True(guest.CanDelete);
        Assert.Null(guest.AuthorPhotoUrl);
        var host = await ReadCreatedAsync(await PostAsync(client, path, "host"));
        Assert.Equal(CommentPhase.Before, host.Phase);

        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(ApiJson.Post($"/v1/events/{id}/attendance/cancel", new { }, "guest"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(client, path, "guest")).StatusCode);
        var publicPage = await PageAsync(client, path);
        Assert.Equal(2, publicPage.Items.Count);
        Assert.All(publicPage.Items, item => Assert.False(item.CanDelete));
        Assert.All((await PageAsync(client, path, "host")).Items, item => Assert.True(item.CanDelete));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.SendAsync(ApiJson.Delete($"{path}/{guest.Id}", "reader"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(ApiJson.Delete($"{path}/{guest.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Delete($"{path}/{guest.Id}", "guest"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Delete($"{path}/{guest.Id}", "host"))).StatusCode);
    }

    [Theory]
    [InlineData(EventVisibility.FriendsOnly)]
    [InlineData(EventVisibility.Unlisted)]
    public async Task Inaccessible_events_return_not_found(EventVisibility visibility)
    {
        await factory.ResetAsync();
        var id = await SeedAsync(visibility);
        using var client = factory.CreateClient();
        var path = PathFor(id);

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Get(path, "stranger"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(client, path, "stranger")).StatusCode);
    }

    [Fact]
    public async Task Share_link_readers_can_list_but_only_attendees_can_post()
    {
        await factory.ResetAsync();
        var id = await SeedAsync(EventVisibility.Unlisted);
        using var client = factory.CreateClient();
        var path = PathFor(id);
        var token = EventReadTests.IssuedShareTokens[id];
        var shared = $"{path}?shareToken={Uri.EscapeDataString(token)}";
        await ReadCreatedAsync(await PostAsync(client, path, "host"));
        Assert.Single((await PageAsync(client, shared)).Items);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(client, shared, "guest")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(
            ApiJson.Post($"/v1/events/{id}/attendance", new { shareToken = token }, "guest"))).StatusCode);

        var guest = await ReadCreatedAsync(await PostAsync(client, shared, "guest"));
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Delete($"{path}/{guest.Id}", "host"))).StatusCode);
        Assert.Single((await PageAsync(client, shared)).Items);
    }

    [Fact]
    public async Task Validates_body_and_stores_phase_after_event_has_ended()
    {
        await factory.ResetAsync();
        var id = await SeedAsync();
        using var client = factory.CreateClient();
        var path = PathFor(id);
        foreach (var body in new[] { " ", new string('x', 1001) })
        {
            var response = await PostAsync(client, path, "host", body);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Contains("https://happengo.app/problems/invalid-comment", await response.Content.ReadAsStringAsync());
        }

        factory.Clock.Set(TestData.Now + Duration.FromHours(2));
        var after = await ReadCreatedAsync(await PostAsync(client, path, "host"));
        Assert.Equal(CommentPhase.After, after.Phase);

        await factory.WithDb(async db =>
        {
            var row = await db.Events.FindAsync(id);
            row!.EndAt = TestData.Now + Duration.FromHours(3);
            await db.SaveChangesAsync();
            return true;
        });
        Assert.Equal(CommentPhase.After, Assert.Single((await PageAsync(client, path)).Items).Phase);
    }

    [Fact]
    public async Task Cancelled_event_closes_composer_but_keeps_list_and_delete()
    {
        await factory.ResetAsync();
        var id = await SeedAsync();
        using var client = factory.CreateClient();
        var path = PathFor(id);
        var comment = await ReadCreatedAsync(await PostAsync(client, path, "host"));

        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(ApiJson.Post($"/v1/events/{id}/cancel", new { }, "host"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await PostAsync(client, path, "host")).StatusCode);
        Assert.Single((await PageAsync(client, path, "host")).Items);
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Delete($"{path}/{comment.Id}", "host"))).StatusCode);
    }

    [Fact]
    public async Task Cursor_pages_all_comments_with_the_same_timestamp_once()
    {
        await factory.ResetAsync();
        var id = await SeedAsync();
        using var client = factory.CreateClient();
        var path = PathFor(id);
        var first = await ReadCreatedAsync(await PostAsync(client, path, "host"));
        var second = await ReadCreatedAsync(await PostAsync(client, path, "host"));
        var page = await PageAsync(client, $"{path}?limit=1");
        Assert.NotNull(page.NextCursor);
        var older = await PageAsync(client, $"{path}?limit=1&cursor={page.NextCursor}");
        Assert.Null(older.NextCursor);
        Assert.Equal(new[] { first.Id, second.Id }.Order(), new[] { Assert.Single(page.Items).Id, Assert.Single(older.Items).Id }.Order());
    }

    [Fact]
    public async Task Pending_and_rejected_requests_do_not_allow_posting()
    {
        await factory.ResetAsync();
        var id = await SeedAsync(approvalMode: ApprovalMode.Approval);
        using var client = factory.CreateClient();
        var attendance = $"/v1/events/{id}/attendance";
        var join = await client.SendAsync(ApiJson.Post(attendance, new { }, "guest"));
        Assert.Equal(HttpStatusCode.OK, join.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(client, PathFor(id), "guest")).StatusCode);

        var userId = await factory.WithDb(db => db.Users.Where(user => user.Subject == "guest").Select(user => user.Id).SingleAsync());
        var reject = await client.SendAsync(ApiJson.Post($"{attendance}/requests/{userId}/reject", new { }, "host"));
        Assert.Equal(HttpStatusCode.OK, reject.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(client, PathFor(id), "guest")).StatusCode);
    }

    private Task<Guid> SeedAsync(EventVisibility visibility = EventVisibility.Public, ApprovalMode approvalMode = ApprovalMode.Open) =>
        factory.WithDb(async db =>
        {
            var owner = EventReadTests.NewUser("host");
            var row = EventReadTests.NewEvent(owner.Id, "Comment event", visibility,
                TestData.Now + Duration.FromHours(1), TestData.Now + Duration.FromHours(2));
            row.ApprovalMode = approvalMode;
            db.Users.Add(owner);
            db.Events.Add(row);
            await db.SaveChangesAsync();
            return row.Id;
        });

    private static string PathFor(Guid id) => $"/v1/events/{id}/comments";

    private static Task<HttpResponseMessage> PostAsync(HttpClient client, string path, string? user, string body = "Here!") =>
        client.SendAsync(ApiJson.Post(path, new { body }, user));

    private static async Task<CommentResponse> ReadCreatedAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.Read<CommentResponse>())!;
    }

    private static async Task<CommentPage> PageAsync(HttpClient client, string path, string? user = null)
    {
        using var response = await client.SendAsync(ApiJson.Get(path, user));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.Read<CommentPage>())!;
    }
}
