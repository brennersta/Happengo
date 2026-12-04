using Happengo.Api.Comments;
using Happengo.Api.Events;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Friends;
using System.Net;
using Happengo.Api.Identity.Profile;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using NodaTime;

namespace Happengo.Api.Tests.Identity;

public sealed class SuspensionTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Suspension_blocks_every_registered_write_except_profile_settings_deletes_and_moderator_routes()
    {
        await factory.ResetAsync();
        using var moderatorHost = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator")
            .UseSetting("Admin:ImportUserIds:0", "suspended"));
        using var client = moderatorHost.CreateClient();
        using var signedIn = await client.SendAsync(ApiJson.Get("/v1/me", "suspended"));
        var id = (await signedIn.Content.Read<ProfileResponse>())!.Id;
        var until = TestData.Now + Duration.FromHours(1);
        using var suspend = await client.SendAsync(ApiJson.Post($"/v1/moderation/users/{id}/suspend",
            new { reason = "Confirmed abuse", until = until.ToDateTimeOffset() }, "moderator"));
        Assert.Equal(HttpStatusCode.OK, suspend.StatusCode);

        using var privacy = await client.SendAsync(ApiJson.Put("/v1/me/attendance-sharing",
            new { shareAttendanceWithFriends = false }, "suspended"));
        Assert.Equal(HttpStatusCode.OK, privacy.StatusCode);

        using var name = await client.SendAsync(ApiJson.Put("/v1/me/display-name",
            new { displayName = "Changed" }, "suspended"));
        Assert.Equal(HttpStatusCode.Forbidden, name.StatusCode);
        Assert.Contains("account_suspended", await name.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        var document = await client.GetFromJsonAsync<JsonObject>("/openapi/v1.json");
        var paths = document!["paths"]!.AsObject();
        Assert.NotEmpty(paths);
        var checkedWrites = 0;
        foreach (var (template, operations) in paths)
        {
            if (template.StartsWith("/v1/moderation/", StringComparison.Ordinal)) continue;
            var path = System.Text.RegularExpressions.Regex.Replace(template, @"\{[^}]+\}", Guid.Empty.ToString());
            foreach (var (verb, _) in operations!.AsObject())
            {
                if (verb is not ("post" or "put" or "patch")) continue;
                if ((verb == "put" && path == "/v1/me/attendance-sharing") || (verb == "post" && template == "/v1/events/{id}/views")) continue;
                using var request = ApiJson.Post(path, new { }, "suspended");
                request.Method = new HttpMethod(verb.ToUpperInvariant());
                using var response = await client.SendAsync(request);
                Assert.True(response.StatusCode == HttpStatusCode.Forbidden, $"{verb} {path}: {response.StatusCode}");
                Assert.Contains("account_suspended", await response.Content.ReadAsStringAsync(), StringComparison.Ordinal);
                checkedWrites++;
            }
        }
        Assert.True(checkedWrites > 0);

        using var profile = await client.SendAsync(ApiJson.Get("/v1/me", "suspended"));
        Assert.True((await profile.Content.Read<ProfileResponse>())!.IsSuspended);
        Assert.DoesNotContain("Confirmed abuse", await profile.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        factory.Clock.Set(until);
        using var expired = await client.SendAsync(ApiJson.Get("/v1/me", "suspended"));
        Assert.False((await expired.Content.Read<ProfileResponse>())!.IsSuspended);
    }
    [Fact]
    public async Task Suspended_owner_events_and_comments_obey_read_time_visibility_and_expiry()
    {
        await factory.ResetAsync();
        using var moderatorHost = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = moderatorHost.CreateClient();
        var publicEvent = await Create(EventVisibility.Public);
        var shared = await Create(EventVisibility.Unlisted);
        var friends = await Create(EventVisibility.FriendsOnly);
        var owner = publicEvent.HostUserId!.Value;

        using var signedIn = await client.SendAsync(ApiJson.Get("/v1/me", "friend"));
        var friend = (await signedIn.Content.Read<ProfileResponse>())!.Id;
        await factory.WithDb(async db =>
        {
            db.Friendships.Add(Friendship.Between(owner, friend, TestData.Now));
            await db.SaveChangesAsync();
        });
        using var revealed = await client.SendAsync(ApiJson.Get($"/v1/events/{shared.Id}/share-link", "host"));
        var share = (await revealed.Content.Read<Happengo.Api.Events.RotateShareLink.RotateShareLinkResponse>())!.ShareToken;
        var commentsPath = $"/v1/events/{friends.Id}/comments";
        using var posted = await client.SendAsync(ApiJson.Post(commentsPath, new CreateCommentRequest("Host message"), "host"));
        Assert.Equal(HttpStatusCode.Created, posted.StatusCode);

        var expiry = TestData.Now + Duration.FromMinutes(30);
        using var suspend = await client.SendAsync(ApiJson.Post($"/v1/moderation/users/{owner}/suspend",
            new { reason = "Confirmed abuse", until = expiry.ToDateTimeOffset() }, "moderator"));
        Assert.Equal(HttpStatusCode.OK, suspend.StatusCode);
        await Status($"/v1/events/{publicEvent.Id}", "friend", HttpStatusCode.NotFound);
        await Status($"/v1/events/shared/{share}", null, HttpStatusCode.NotFound);
        await Status($"/v1/events/{publicEvent.Id}", "host", HttpStatusCode.OK);
        await Status($"/v1/events/{friends.Id}", "friend", HttpStatusCode.OK);
        using var hiddenComments = await client.SendAsync(ApiJson.Get(commentsPath, "friend"));
        Assert.Empty((await hiddenComments.Content.Read<CommentPage>())!.Items);
        using var authorComments = await client.SendAsync(ApiJson.Get(commentsPath, "host"));
        Assert.Single((await authorComments.Content.Read<CommentPage>())!.Items);

        factory.Clock.Set(expiry);
        await Status($"/v1/events/{publicEvent.Id}", "friend", HttpStatusCode.OK);
        await Status($"/v1/events/shared/{share}", null, HttpStatusCode.OK);
        using var restored = await client.SendAsync(ApiJson.Get(commentsPath, "friend"));
        Assert.Single((await restored.Content.Read<CommentPage>())!.Items);

        async Task Status(string path, string? user, HttpStatusCode expected)
        {
            using var response = await client.SendAsync(ApiJson.Get(path, user));
            Assert.Equal(expected, response.StatusCode);
        }

        async Task<EventResponse> Create(EventVisibility visibility)
        {
            using var response = await client.SendAsync(ApiJson.Post("/v1/events", new CreateEventRequest
            {
                Title = "Event visibility test",
                StartAt = TestData.Now.ToDateTimeOffset().AddHours(1),
                EndAt = TestData.Now.ToDateTimeOffset().AddHours(2),
                Address = "Tallinn",
                Longitude = 24.75,
                Latitude = 59.43,
                TimeZoneId = "Europe/Tallinn",
                Visibility = visibility,
                ApprovalMode = ApprovalMode.Open,
                Tags = [EventTag.Music],
            }, "host"));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            return (await response.Content.Read<EventResponse>())!;
        }
    }

}
