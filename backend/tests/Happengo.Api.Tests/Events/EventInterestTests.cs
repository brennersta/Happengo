using System.Net;
using Happengo.Api.Attendance;
using Happengo.Api.Events;
using Happengo.Api.Friends;
using Happengo.Api.Tests.Support;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Tests.Events;

public sealed class EventInterestTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Interest_is_idempotent_and_does_not_grant_comment_or_past_access()
    {
        var (id, _) = await SeedAsync();
        var client = factory.CreateClient();
        var path = $"/v1/events/{id}";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(ApiJson.Put(path + "/interest", new { }))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(ApiJson.Delete(path + "/interest"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.SendAsync(ApiJson.Put(path + "/interest", new { }, "owner"))).StatusCode);
        for (var attempt = 0; attempt < 2; attempt++)
        {
            Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Put(path + "/interest", new { }, "guest"))).StatusCode);
        }
        var viewerEvent = await Read(client, path, "guest");
        Assert.True(viewerEvent.IsInterested);
        Assert.Equal(1, viewerEvent.InterestedCount);
        var anonymousEvent = await Read(client, path);
        Assert.False(anonymousEvent.IsInterested);
        Assert.Equal(1, anonymousEvent.InterestedCount);
        Assert.Equal(1, anonymousEvent.AttendingCount);

        var myEvents = await (await client.SendAsync(ApiJson.Get("/v1/events/mine", "guest"))).Content.Read<EventMapResponse>();
        Assert.Empty(myEvents!.Items);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.SendAsync(ApiJson.Post(path + "/comments",
            new { body = "See you" }, "guest"))).StatusCode);
        var albumUpload = await client.SendAsync(ApiJson.Post(path + "/cover/upload-url", new { contentType = "image/png" }, "guest"));
        Assert.Equal(HttpStatusCode.NotFound, albumUpload.StatusCode);

        for (var attempt = 0; attempt < 2; attempt++)
        {
            Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Delete(path + "/interest", "guest"))).StatusCode);
        }
        Assert.Equal(0, (await Read(client, path, "guest")).InterestedCount);
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Put(path + "/interest", new { }, "guest"))).StatusCode);
        await factory.WithDb(db => db.Events.Where(e => e.Id == id)
            .ExecuteUpdateAsync(set => set.SetProperty(e => e.EndAt, TestData.Now)));
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Get(path, "guest"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Delete(path + "/interest", "guest"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.SendAsync(ApiJson.Delete(path + "/interest", "owner"))).StatusCode);
    }

    [Theory]
    [InlineData(ApprovalMode.Open, AttendanceStatus.Attending, 0)]
    [InlineData(ApprovalMode.Approval, AttendanceStatus.Requested, 1)]
    public async Task Unlisted_interest_requires_token_and_is_removed_only_when_attending(
        ApprovalMode mode, AttendanceStatus status, int remaining)
    {
        var (id, token) = await SeedAsync(EventVisibility.Unlisted, mode);
        var client = factory.CreateClient();
        var path = $"/v1/events/{id}";
        var shared = $"/v1/events/shared/{token}";
        Assert.Equal(0, (await Read(client, shared)).InterestedCount);
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Put(path + "/interest", new { }, "guest"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Put(path + "/interest", new { shareToken = token }, "guest"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Delete(path + $"/interest?shareToken={token}", "guest"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Put(path + $"/interest?shareToken={token}", new { }, "guest"))).StatusCode);
        Assert.True((await Read(client, shared, "guest")).IsInterested);

        var join = await client.SendAsync(ApiJson.Post(path + "/attendance", new JoinEventRequest(token), "guest"));
        Assert.Equal(HttpStatusCode.OK, join.StatusCode);
        Assert.Equal(status, (await join.Content.Read<AttendanceResponse>())!.Status);
        Assert.Equal(remaining, (await Read(client, shared, "guest")).InterestedCount);
        if (status == AttendanceStatus.Attending)
        {
            Assert.Equal(HttpStatusCode.Conflict, (await client.SendAsync(ApiJson.Put(path + $"/interest?shareToken={token}", new { }, "guest"))).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(ApiJson.Post(path + "/attendance/cancel", new { }, "guest"))).StatusCode);
            Assert.False((await Read(client, shared, "guest")).IsInterested);
        }
    }

    [Fact]
    public async Task Cancelled_event_conflicts_and_a_share_token_does_not_open_friends_only_visibility()
    {
        var (id, _) = await SeedAsync();
        var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(ApiJson.Post($"/v1/events/{id}/cancel", new { }, "owner"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.SendAsync(ApiJson.Put($"/v1/events/{id}/interest", new { }, "guest"))).StatusCode);

        var (privateId, token) = await SeedAsync(EventVisibility.FriendsOnly);
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Get($"/v1/events/{privateId}?shareToken={token}", "guest"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Put($"/v1/events/{privateId}/interest", new { shareToken = token }, "guest"))).StatusCode);

        await factory.WithDb(async db =>
        {
            var ownerId = await db.Events.Where(e => e.Id == privateId).Select(e => e.OwnerId).SingleAsync();
            var friend = EventReadTests.NewUser("invited-friend");
            db.Users.Add(friend);
            db.Friendships.Add(Friendship.Between(ownerId!.Value, friend.Id, TestData.Now));
            await db.SaveChangesAsync();
        });
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Put($"/v1/events/{privateId}/interest", new { }, "invited-friend"))).StatusCode);
    }

    private async Task<(Guid Id, string Token)> SeedAsync(
        EventVisibility visibility = EventVisibility.Public, ApprovalMode mode = ApprovalMode.Open)
    {
        await factory.ResetAsync();
        return await factory.WithDb(async db =>
        {
            var owner = EventReadTests.NewUser("owner");
            var item = EventReadTests.NewEvent(owner.Id, "interest event", visibility,
                TestData.Now - Duration.FromHours(1), TestData.Now + Duration.FromHours(1));
            item.ApprovalMode = mode;
            db.Users.Add(owner);
            db.Events.Add(item);
            AttendanceAccess.AddOwnerAttending(db, item.Id, owner.Id, TestData.Now);
            await db.SaveChangesAsync();
            return (item.Id, EventReadTests.IssuedShareTokens[item.Id]);
        });
    }

    private static async Task<EventResponse> Read(HttpClient client, string path, string? viewer = null)
    {
        var response = await client.SendAsync(ApiJson.Get(path, viewer));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.Read<EventResponse>())!;
    }
}
