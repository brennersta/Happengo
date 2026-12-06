using Happengo.Api.Events.Reactions;
using System.Net;
using System.Text.Json;
using Happengo.Api.Attendance;
using Happengo.Api.Events;
using Happengo.Api.Friends;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Infrastructure;
using Happengo.Api.Tests.Support;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Tests.Events;

public sealed class AttendanceRouteTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Approval_flow_lists_pending_requests_approves_then_allows_attendee_to_cancel()
    {
        await factory.ResetAsync();
        var created = await CreateAsync("owner", ApprovalMode.Approval);
        var join = await factory.CreateClient().SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance", new JoinEventRequest(null), "guest"));

        Assert.Equal(HttpStatusCode.OK, join.StatusCode);
        var requested = await join.Content.Read<AttendanceResponse>();
        Assert.Equal(AttendanceStatus.Requested, requested!.Status);
        Assert.Equal(1, requested.AttendingCount);

        var guestId = await UserIdAsync("guest");
        var owner = factory.CreateClient();
        var pendingResponse = await owner.SendAsync(ApiJson.Get(
            $"/v1/events/{created.Id}/attendance/requests", "owner"));
        var pending = await pendingResponse.Content.Read<PendingAttendanceResponse>();
        Assert.Equal(HttpStatusCode.OK, pendingResponse.StatusCode);
        Assert.Single(pending!.Requests);
        var guestRequest = pending.Requests[0];
        Assert.Equal(guestId, guestRequest.UserId);
        Assert.Equal("guest", guestRequest.DisplayName);
        Assert.Equal(TestData.Now.ToDateTimeOffset(), guestRequest.RequestedAt);
        using (var document = JsonDocument.Parse(await pendingResponse.Content.ReadAsStringAsync()))
        {
            var requestJson = document.RootElement.GetProperty("requests")[0];
            Assert.Equal(
                ["displayName", "requestedAt", "userId"],
                requestJson.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal).ToArray());
            Assert.DoesNotContain("email", requestJson.GetRawText(), StringComparison.OrdinalIgnoreCase);
        }

        var approved = await owner.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance/requests/{guestId}/approve", new { }, "owner"));
        var attending = await approved.Content.Read<AttendanceResponse>();
        Assert.Equal(HttpStatusCode.OK, approved.StatusCode);
        Assert.Equal(AttendanceStatus.Attending, attending!.Status);
        Assert.Equal(2, attending.AttendingCount);

        var cancelledResponse = await factory.CreateClient().SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance/cancel", new { }, "guest"));
        var cancelled = await cancelledResponse.Content.Read<AttendanceResponse>();
        Assert.Equal(HttpStatusCode.OK, cancelledResponse.StatusCode);
        Assert.Equal(AttendanceStatus.Cancelled, cancelled!.Status);
        Assert.Equal(1, cancelled.AttendingCount);

        using var guest = factory.CreateClient();
        using var rejoin = await guest.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance", new { }, "guest"));
        Assert.Equal(HttpStatusCode.OK, rejoin.StatusCode);
        var renewed = (await rejoin.Content.Read<AttendanceResponse>())!;
        Assert.Equal(AttendanceStatus.Requested, renewed.Status);
        Assert.Equal(1, renewed.AttendingCount);
    }

    [Fact]
    public async Task Open_event_join_is_idempotent_and_anonymous_join_is_rejected()
    {
        await factory.ResetAsync();
        var created = await CreateAsync("open-owner", ApprovalMode.Open);
        var client = factory.CreateClient();

        var anonymous = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance", new JoinEventRequest(null)));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        var first = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance", new JoinEventRequest(null), "guest"));
        var second = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance", new JoinEventRequest(null), "guest"));
        var body = await second.Content.Read<AttendanceResponse>();
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Equal(AttendanceStatus.Attending, body!.Status);
        Assert.Equal(2, body.AttendingCount);
        using var cancelled = await client.SendAsync(ApiJson.Delete($"/v1/events/{created.Id}/attendance", "guest"));
        Assert.Equal(HttpStatusCode.OK, cancelled.StatusCode);
        using var rejoin = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance", new JoinEventRequest(null), "guest"));
        Assert.Equal(HttpStatusCode.OK, rejoin.StatusCode);
        var renewed = (await rejoin.Content.Read<AttendanceResponse>())!;
        Assert.Equal(AttendanceStatus.Attending, renewed.Status);
        Assert.Equal(2, renewed.AttendingCount);
        Assert.Equal(2, await factory.WithDb(db => db.Attendances.CountAsync(row => row.EventId == created.Id)));
    }

    [Fact]
    public async Task Owner_can_reject_a_request_and_rejected_user_cannot_reopen_it()
    {
        await factory.ResetAsync();
        var created = await CreateAsync("reject-owner", ApprovalMode.Approval);
        var client = factory.CreateClient();
        var request = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance", new JoinEventRequest(null), "rejected-user"));
        Assert.Equal(HttpStatusCode.OK, request.StatusCode);

        var userId = await UserIdAsync("rejected-user");
        var rejected = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance/requests/{userId}/reject", new { }, "reject-owner"));
        var rejectedBody = await rejected.Content.Read<AttendanceResponse>();
        Assert.Equal(HttpStatusCode.OK, rejected.StatusCode);
        Assert.Equal(AttendanceStatus.Rejected, rejectedBody!.Status);
        Assert.Equal(1, rejectedBody.AttendingCount);

        var retry = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance", new JoinEventRequest(null), "rejected-user"));
        Assert.Equal(HttpStatusCode.Conflict, retry.StatusCode);
        var stored = await factory.WithDb(db => db.Attendances
            .Where(row => row.EventId == created.Id && row.UserId == userId)
            .Select(row => row.Status)
            .SingleAsync());
        Assert.Equal(AttendanceStatus.Rejected, stored);
    }

    [Fact]
    public async Task Caller_can_read_only_their_own_attendance_state()
    {
        await factory.ResetAsync();
        var created = await CreateAsync("state-owner", ApprovalMode.Approval);
        var client = factory.CreateClient();
        var guestRead = await client.SendAsync(ApiJson.Get(
            $"/v1/events/{created.Id}/attendance/me", "state-guest"));
        var notJoined = await guestRead.Content.Read<MyAttendanceResponse>();
        Assert.Equal(HttpStatusCode.OK, guestRead.StatusCode);
        Assert.Null(notJoined!.Status);

        await client.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance", new JoinEventRequest(null), "state-guest"));
        var ownerRead = await client.SendAsync(ApiJson.Get(
            $"/v1/events/{created.Id}/attendance/me", "state-owner"));
        var ownerState = await ownerRead.Content.Read<MyAttendanceResponse>();
        Assert.Equal(HttpStatusCode.OK, ownerRead.StatusCode);
        Assert.Equal(AttendanceStatus.Attending, ownerState!.Status);

        var anonymous = await client.SendAsync(ApiJson.Get($"/v1/events/{created.Id}/attendance/me"));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
    }

    [Fact]
    public async Task Unlisted_event_requires_share_token_and_friends_only_requires_invite()
    {
        await factory.ResetAsync();
        var unlisted = await CreateAsync("unlisted-owner", ApprovalMode.Open, EventVisibility.Unlisted);
        Assert.Null(unlisted.ShareToken);
        var token = ShareToken.New();
        await factory.WithDb(async db =>
        {
            var row = await db.Events.SingleAsync(item => item.Id == unlisted.Id);
            row.ShareTokenHash = ShareToken.Hash(token);
            await db.SaveChangesAsync();
        });
        var client = factory.CreateClient();

        var withoutToken = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{unlisted.Id}/attendance", new JoinEventRequest(null), "guest"));
        var withToken = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{unlisted.Id}/attendance", new JoinEventRequest(token), "guest"));
        Assert.Equal(HttpStatusCode.NotFound, withoutToken.StatusCode);
        Assert.Equal(HttpStatusCode.OK, withToken.StatusCode);

        var friendsOnly = await CreateAsync("friends-owner", ApprovalMode.Open, EventVisibility.FriendsOnly);
        var denied = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{friendsOnly.Id}/attendance", new JoinEventRequest(null), "invitee"));
        Assert.Equal(HttpStatusCode.NotFound, denied.StatusCode);

        await BefriendAsync("friends-owner", "invitee");
        var allowed = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{friendsOnly.Id}/attendance", new JoinEventRequest(null), "invitee"));
        Assert.Equal(HttpStatusCode.OK, allowed.StatusCode);
    }

    [Fact]
    public async Task Owner_cannot_manage_another_event_and_ended_event_rejects_join()
    {
        await factory.ResetAsync();
        var created = await CreateAsync("actual-owner", ApprovalMode.Approval);
        var guestId = Guid.CreateVersion7();
        var client = factory.CreateClient();
        var ownerRoute = await client.SendAsync(ApiJson.Get(
            $"/v1/events/{created.Id}/attendance/requests", "stranger"));
        Assert.Equal(HttpStatusCode.NotFound, ownerRoute.StatusCode);
        var anonymous = await client.SendAsync(ApiJson.Get(
            $"/v1/events/{created.Id}/attendance/requests"));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        Assert.Contains("problem+json", anonymous.Content.Headers.ContentType?.MediaType, StringComparison.Ordinal);

        factory.Clock.Set(TestData.Now + Duration.FromHours(4));
        var ended = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance", new JoinEventRequest(null), "guest"));
        Assert.Equal(HttpStatusCode.Conflict, ended.StatusCode);
        var problem = await ended.Content.Read<Microsoft.AspNetCore.Mvc.ProblemDetails>();
        Assert.Equal(ProblemTypes.InvalidAttendance, problem!.Type);

        var decisionByStranger = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{created.Id}/attendance/requests/{guestId}/approve", new { }, "stranger"));
        Assert.Equal(HttpStatusCode.NotFound, decisionByStranger.StatusCode);
    }

    [Fact]
    public async Task Reactions_require_a_completed_event_and_confirmed_attendance()
    {
        await factory.ResetAsync();
        var created = await CreateAsync("owner", ApprovalMode.Open);
        using var client = factory.CreateClient();
        var path = $"/v1/events/{created.Id}/reactions";
        using var join = await client.SendAsync(ApiJson.Post($"/v1/events/{created.Id}/attendance", new { }, "guest"));
        Assert.Equal(HttpStatusCode.OK, join.StatusCode);
        using var earlyRead = await client.SendAsync(ApiJson.Get(path, "guest"));
        Assert.Equal(HttpStatusCode.NotFound, earlyRead.StatusCode);
        using var early = await client.SendAsync(ApiJson.Put(path, new { reaction = "fun" }, "guest"));
        Assert.Equal(HttpStatusCode.NotFound, early.StatusCode);

        factory.Clock.Set(Instant.FromDateTimeOffset(created.EndAt));
        using var stranger = await client.SendAsync(ApiJson.Get(path, "stranger"));
        Assert.Equal(HttpStatusCode.NotFound, stranger.StatusCode);
        using var invalid = await client.SendAsync(ApiJson.Put(path, new { reaction = "invalid" }, "guest"));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        using var first = await client.SendAsync(ApiJson.Put(path, new { reaction = "fun" }, "guest"));
        Assert.Equal(new EventReactionsResponse("fun", 0, 1, 0), await first.Content.Read<EventReactionsResponse>());
        using var changed = await client.SendAsync(ApiJson.Put(path, new { reaction = "lovedIt" }, "guest"));
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        using var persisted = await client.SendAsync(ApiJson.Get(path, "guest"));
        Assert.Equal(new EventReactionsResponse("lovedIt", 1, 0, 0), await persisted.Content.Read<EventReactionsResponse>());
    }

    private async Task<EventResponse> CreateAsync(
        string owner,
        ApprovalMode approvalMode,
        EventVisibility visibility = EventVisibility.Public)
    {
        var body = new CreateEventRequest
        {
            Title = "Attendance test",
            Description = "Test",
            StartAt = TestData.Now.ToDateTimeOffset().AddHours(1),
            EndAt = TestData.Now.ToDateTimeOffset().AddHours(3),
            TimeZoneId = "Europe/Tallinn",
            Address = "Tallinn",
            Longitude = TestData.InsideLng,
            Latitude = TestData.InsideLat,
            Visibility = visibility,
            ApprovalMode = approvalMode,
            Tags = [EventTag.Food],
        };
        var response = await factory.CreateClient().SendAsync(ApiJson.Post("/v1/events", body, owner));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.Read<EventResponse>())!;
    }

    private Task<Guid> UserIdAsync(string subject) =>
        factory.WithDb(db => db.Users.Where(user => user.Subject == subject).Select(user => user.Id).SingleAsync());

    private async Task BefriendAsync(string leftSubject, string rightSubject)
    {
        var left = await UserIdAsync(leftSubject);
        var right = await UserIdAsync(rightSubject);
        await factory.WithDb(async db =>
        {
            db.Friendships.Add(Friendship.Between(left, right, TestData.Now));
            await db.SaveChangesAsync();
        });
    }
}
