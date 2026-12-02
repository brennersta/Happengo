using System.Net;
using Happengo.Api.Events;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Identity.Profile;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;

namespace Happengo.Api.Tests.Identity;

public sealed class PublicProfileTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Readable_event_opens_unverified_profile_only_to_signed_in_viewers()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = host.CreateClient();
        var end = TestData.Now.ToDateTimeOffset().AddHours(2);
        using var created = await client.SendAsync(ApiJson.Post("/v1/events", new CreateEventRequest
        {
            Title = "Profile gathering",
            StartAt = end.AddHours(-1),
            EndAt = end,
            TimeZoneId = "Europe/Tallinn",
            Address = "Tallinn",
            Longitude = TestData.InsideLng,
            Latitude = TestData.InsideLat,
            Visibility = EventVisibility.Public,
            ApprovalMode = ApprovalMode.Open,
            Tags = [EventTag.Music],
        }, "host"));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var item = (await created.Content.Read<EventResponse>())!;
        var id = Assert.IsType<Guid>(item.HostUserId);
        using var anon = await client.SendAsync(ApiJson.Get($"/v1/users/{id}"));
        Assert.Equal(HttpStatusCode.NotFound, anon.StatusCode);
        using var reader = await client.SendAsync(ApiJson.Get($"/v1/users/{id}", "reader"));
        Assert.Equal(HttpStatusCode.OK, reader.StatusCode);
        Assert.Equal(item.Id, Assert.Single((await reader.Content.Read<PublicProfileResponse>())!.UpcomingEvents).Id);

        using var anonymousEvent = await client.SendAsync(ApiJson.Get($"/v1/events/{item.Id}"));
        Assert.Null((await anonymousEvent.Content.Read<EventResponse>())!.HostUserId);
        using var verify = await client.SendAsync(ApiJson.Post($"/v1/moderation/users/{id}/verify",
            new VerifyProfileRequest("organization", "Community group", "Confirmed host"), "moderator"));
        Assert.Equal(HttpStatusCode.OK, verify.StatusCode);
        using var publicEvent = await client.SendAsync(ApiJson.Get($"/v1/events/{item.Id}"));
        Assert.Equal("Community group", (await publicEvent.Content.Read<EventResponse>())!.HostVerification?.Label);

        await factory.WithDb(db => db.Users.Where(row => row.Id == id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.SuspendedAt, TestData.Now)));
        using var suspended = await client.SendAsync(ApiJson.Get($"/v1/users/{id}", "reader"));
        Assert.Equal(HttpStatusCode.NotFound, suspended.StatusCode);
        using var self = await client.SendAsync(ApiJson.Get($"/v1/users/{id}", "host"));
        Assert.Equal(HttpStatusCode.OK, self.StatusCode);
        using var moderator = await client.SendAsync(ApiJson.Get($"/v1/users/{id}", "moderator"));
        Assert.True((await moderator.Content.Read<PublicProfileResponse>())!.CanModerate);
    }
}
