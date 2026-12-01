using System.Net;
using Happengo.Api.Attendance;
using Happengo.Api.Events;
using Happengo.Api.Events.RotateShareLink;
using Happengo.Api.Infrastructure;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Tests.Events;

public sealed class ShareLinkRotationTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Owner_rotation_replaces_hash_and_invalidates_old_link_without_grants_or_attendance_changes()
    {
        var (eventId, oldToken) = await SeedUnlistedEvent();
        var client = factory.CreateClient();
        var response = await PostAs(client, $"/v1/events/{eventId}/share-link", "owner");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var issued = (await response.Content.Read<RotateShareLinkResponse>())!;
        Assert.Equal(eventId, issued.EventId);
        Assert.NotEqual(oldToken, issued.ShareToken);
        Assert.True(ShareToken.TryCanonicalize(issued.ShareToken, out var canonical));

        var storedHash = await factory.WithDb(db => db.Events
            .Where(row => row.Id == eventId)
            .Select(row => row.ShareTokenHash)
            .SingleAsync());
        Assert.Equal(ShareToken.Hash(canonical), storedHash);
        Assert.NotEqual(ShareToken.Hash(oldToken), storedHash);

        var oldRead = await client.GetAsync($"/v1/events/shared/{Uri.EscapeDataString(oldToken)}");
        var newRead = await client.GetAsync($"/v1/events/shared/{Uri.EscapeDataString(issued.ShareToken)}");
        Assert.Equal(HttpStatusCode.NotFound, oldRead.StatusCode);
        Assert.Equal(HttpStatusCode.OK, newRead.StatusCode);

        var attendanceCount = await factory.WithDb(db => db.Attendances.CountAsync(row => row.EventId == eventId));
        var inviteCount = await factory.WithDb(db => db.EventInvites.CountAsync(row => row.EventId == eventId));
        Assert.Equal(1, attendanceCount);
        Assert.Equal(0, inviteCount);
        var detail = await client.SendAsync(ApiJson.Get($"/v1/events/{eventId}", "owner"));
        Assert.Equal(HttpStatusCode.OK, detail.StatusCode);
        Assert.Null((await detail.Content.Read<EventResponse>())!.ShareToken);
    }

    [Fact]
    public async Task Anonymous_and_non_owner_rotation_attempts_return_problem_details_401_and_404()
    {
        var (eventId, oldToken) = await SeedUnlistedEvent();
        var client = factory.CreateClient();

        using var anonymousRequest = new HttpRequestMessage(HttpMethod.Post, $"/v1/events/{eventId}/share-link");
        var anonymous = await client.SendAsync(anonymousRequest);
        await AssertProblem(anonymous, HttpStatusCode.Unauthorized, ProblemTypes.Unauthorized);

        var nonOwner = await PostAs(client, $"/v1/events/{eventId}/share-link", "not-owner");
        await AssertProblem(nonOwner, HttpStatusCode.NotFound, ProblemTypes.NotFound);

        var storedHash = await factory.WithDb(db => db.Events
            .Where(row => row.Id == eventId)
            .Select(row => row.ShareTokenHash)
            .SingleAsync());
        Assert.Equal(ShareToken.Hash(oldToken), storedHash);
    }

    [Fact]
    public async Task Reveal_is_stable_owner_only_and_follows_explicit_rotation()
    {
        var (eventId, _) = await SeedUnlistedEvent();
        var client = factory.CreateClient();
        var link = $"/v1/events/{eventId}/share-link";

        await AssertProblem(await client.GetAsync(link), HttpStatusCode.Unauthorized, ProblemTypes.Unauthorized);
        await AssertProblem(await client.SendAsync(ApiJson.Get(link, "viewer")), HttpStatusCode.NotFound, ProblemTypes.NotFound);
        var firstResponse = await client.SendAsync(ApiJson.Get(link, "owner"));
        Assert.Equal(HttpStatusCode.OK, firstResponse.StatusCode);
        Assert.True(firstResponse.Headers.CacheControl?.NoStore == true);
        var first = (await firstResponse.Content.Read<RotateShareLinkResponse>())!;
        var second = await (await client.SendAsync(ApiJson.Get(link, "owner"))).Content.Read<RotateShareLinkResponse>();
        Assert.Equal(first, second);

        var shared = await client.GetAsync($"/v1/events/shared/{first.ShareToken}");
        Assert.Equal(HttpStatusCode.OK, shared.StatusCode);
        Assert.Null((await shared.Content.Read<EventResponse>())!.ShareToken);
        var ownerDetail = await client.SendAsync(ApiJson.Get($"/v1/events/{eventId}", "owner"));
        Assert.Null((await ownerDetail.Content.Read<EventResponse>())!.ShareToken);

        var rotated = (await (await PostAs(client, link, "owner")).Content.Read<RotateShareLinkResponse>())!;
        Assert.NotEqual(first.ShareToken, rotated.ShareToken);
        Assert.Equal(rotated, await (await client.SendAsync(ApiJson.Get(link, "owner"))).Content.Read<RotateShareLinkResponse>());
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/v1/events/shared/{first.ShareToken}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/v1/events/shared/{rotated.ShareToken}")).StatusCode);
        Assert.Equal(1, await factory.WithDb(db => db.Attendances.CountAsync(row => row.EventId == eventId)));
        Assert.Equal(0, await factory.WithDb(db => db.EventInvites.CountAsync(row => row.EventId == eventId)));
        Assert.Equal(0, await factory.WithDb(db => db.EventInterests.CountAsync(row => row.EventId == eventId)));
    }

    [Theory]
    [InlineData(EventVisibility.Public)]
    [InlineData(EventVisibility.FriendsOnly)]
    public async Task Owner_cannot_reveal_links_for_other_visibilities(EventVisibility visibility)
    {
        await factory.ResetAsync();
        var id = await factory.WithDb(async db =>
        {
            var owner = EventReadTests.NewUser("owner");
            var item = EventReadTests.NewEvent(owner.Id, "event", visibility, TestData.Now, TestData.Now + Duration.FromHours(1));
            db.Users.Add(owner);
            db.Events.Add(item);
            await db.SaveChangesAsync();
            return item.Id;
        });
        var client = factory.CreateClient();
        await AssertProblem(await client.SendAsync(ApiJson.Get($"/v1/events/{id}/share-link", "owner")),
            HttpStatusCode.NotFound, ProblemTypes.NotFound);
    }

    private async Task<(Guid EventId, string OldToken)> SeedUnlistedEvent()
    {
        await factory.ResetAsync();
        return await factory.WithDb(async db =>
        {
            var owner = EventReadTests.NewUser("owner");
            db.Users.Add(owner);
            var item = EventReadTests.NewEvent(
                owner.Id,
                "private link event",
                EventVisibility.Unlisted,
                TestData.Now + Duration.FromHours(1),
                TestData.Now + Duration.FromHours(2));
            var oldToken = EventReadTests.IssuedShareTokens[item.Id];
            db.Events.Add(item);
            AttendanceAccess.AddOwnerAttending(db, item.Id, owner.Id, TestData.Now);
            await db.SaveChangesAsync();
            return (item.Id, oldToken);
        });
    }

    private static async Task<HttpResponseMessage> PostAs(HttpClient client, string uri, string subject)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, uri);
        request.Headers.Add(TestAuthHandler.HeaderName, subject);
        return await client.SendAsync(request);
    }

    private static async Task AssertProblem(HttpResponseMessage response, HttpStatusCode status, string type)
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.Read<ProblemDetails>();
        Assert.NotNull(problem);
        Assert.Equal((int)status, problem.Status);
        Assert.Equal(type, problem.Type);
    }
}
