using System.Net;
using Happengo.Api.Events;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Events.RotateShareLink;
using Happengo.Api.Events.Views;
using Happengo.Api.Identity.Profile;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Tests.Events;

public sealed class EventViewTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Views_are_independent_deduplicated_in_Tallinn_and_visible_only_to_owner_and_moderator()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = host.CreateClient();
        var now = Instant.FromUtc(2026, 12, 2, 21, 59);
        factory.Clock.Set(now);
        var id = await Create(client, "Hosted event", now + Duration.FromMinutes(5));
        var key = Guid.NewGuid().ToString();
        using var map = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}"));
        using var detail = await client.SendAsync(ApiJson.Get($"/v1/events/{id}", "reader"));
        Assert.Equal(HttpStatusCode.OK, map.StatusCode);
        Assert.Equal(HttpStatusCode.OK, detail.StatusCode);
        Assert.Equal(0, await Count(id));
        Assert.DoesNotContain("pageViewCount", await detail.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        await Post(client, id, "preview", key.ToUpperInvariant());
        await Post(client, id, "preview", key);
        await Post(client, id, "page", key);
        await Post(client, id, "page", Guid.NewGuid().ToString(), "reader");
        await Post(client, id, "page", Guid.NewGuid().ToString(), "reader");
        await Post(client, id, "page", key, "host");
        Assert.Equal(3, await Count(id));

        factory.Clock.Set(now + Duration.FromMinutes(2)); // 00:01 in Tallinn, still December 2 UTC.
        await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => Post(client, id, "preview", key)));
        Assert.Equal(4, await Count(id));

        foreach (var reader in new[] { "host", "moderator" })
        {
            using var response = await client.SendAsync(ApiJson.Get($"/v1/events/{id}", reader));
            var item = (await response.Content.Read<EventResponse>())!;
            Assert.Equal(2, item.PreviewOpenCount);
            Assert.Equal(2, item.PageViewCount);
        }
        using var mine = await client.SendAsync(ApiJson.Get("/v1/events/mine?scope=hosting", "host"));
        var hosted = Assert.Single((await mine.Content.Read<EventMapResponse>())!.Items);
        Assert.Equal(2, hosted.PreviewOpenCount);
        Assert.Equal(2, hosted.PageViewCount);
        using var anonymous = await client.SendAsync(ApiJson.Get($"/v1/events/{id}"));
        Assert.DoesNotContain("previewOpenCount", await anonymous.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Unlisted_views_require_a_token_and_bad_requests_do_not_store_receipts()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var id = await Create(client, "Unlisted event", TestData.Now + Duration.FromMinutes(10), EventVisibility.Unlisted);
        var key = Guid.NewGuid().ToString();
        await Post(client, id, "page", key, expected: HttpStatusCode.NotFound);
        await Post(client, id, "page", "invalid", expected: HttpStatusCode.BadRequest);
        await Post(client, id, "page", null, expected: HttpStatusCode.BadRequest);
        await Post(client, id, null, key, expected: HttpStatusCode.BadRequest);
        await Post(client, id, "other", key, expected: HttpStatusCode.BadRequest);
        using var missing = await client.SendAsync(ApiJson.Post($"/v1/events/{id}/views", new { }));
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
        using var link = await client.SendAsync(ApiJson.Get($"/v1/events/{id}/share-link", "host"));
        var token = (await link.Content.Read<RotateShareLinkResponse>())!.ShareToken;
        using var shared = await client.SendAsync(ApiJson.Get($"/v1/events/shared/{token}"));
        Assert.Equal(HttpStatusCode.OK, shared.StatusCode);
        Assert.Equal(0, await Count(id));
        await Post(client, id, "page", key, shareToken: token);
        Assert.Equal(1, await Count(id));
    }

    [Fact]
    public async Task Popularity_counts_distinct_recent_viewers_and_uses_start_time_to_break_ties()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var early = await Create(client, "Earlier event", TestData.Now + Duration.FromMinutes(5));
        var late = await Create(client, "Later event", TestData.Now + Duration.FromMinutes(15));
        var viewer = Guid.NewGuid().ToString();
        await Post(client, early, "page", Guid.NewGuid().ToString());
        await Post(client, late, "preview", viewer);
        await Post(client, late, "page", viewer);

        Assert.Equal(new[] { early, late }, await List("&sort=popular"));
        await Post(client, late, "page", Guid.NewGuid().ToString());
        factory.Clock.Set(TestData.Now + Duration.FromMinutes(6));
        Assert.Equal(new[] { late, early }, await List("&sort=popular"));
        Assert.Equal(new[] { early, late }, await List(""));
        Assert.Equal(new[] { early, late }, await List("&sort=time"));
        Assert.Equal(new[] { early }, await List("&sort=popular&happeningNow=true"));
        await factory.WithDb(db => db.Set<EventView>().Where(row => row.EventId == late)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.CreatedAt, TestData.Now - Duration.FromDays(8))));
        Assert.Equal(new[] { early, late }, await List("&sort=popular"));
        using var interested = await client.SendAsync(ApiJson.Put($"/v1/events/{late}/interest", new { }, "interested-user"));
        Assert.Equal(HttpStatusCode.NoContent, interested.StatusCode);
        Assert.Equal(new[] { late, early }, await List("&sort=popular"));
        await Join(client, late, "first-attendee");
        await Join(client, late, "second-attendee");
        Assert.Equal(new[] { late, early }, await List("&sort=popular"));

        using var invalid = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}&sort=unknown"));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);

        async Task<Guid[]> List(string suffix)
        {
            using var response = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}{suffix}"));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.Read<EventMapResponse>())!.Items.Select(item => item.Id).ToArray();
        }
    }

    [Fact]
    public async Task Suspended_readers_can_record_views_with_a_separate_budget()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(builder => builder
            .UseSetting("RateLimiting:Views:PermitLimit", "1"));
        using var client = host.CreateClient();
        var id = await Create(client, "Readable event", TestData.Now + Duration.FromMinutes(5));
        using var response = await client.SendAsync(ApiJson.Get("/v1/me", "suspended-reader"));
        var reader = (await response.Content.Read<ProfileResponse>())!.Id;
        await factory.WithDb(db => db.Users.Where(row => row.Id == reader)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.SuspendedAt, TestData.Now)));

        await Post(client, id, "preview", null, "suspended-reader");
        await Post(client, id, "page", null, "suspended-reader", expected: HttpStatusCode.TooManyRequests);
        using var blocked = await client.SendAsync(ApiJson.Post($"/v1/events/{id}/attendance", new { }, "suspended-reader"));
        Assert.Equal(HttpStatusCode.Forbidden, blocked.StatusCode);
        using var write = await client.SendAsync(ApiJson.Put("/v1/me/attendance-sharing",
            new { shareAttendanceWithFriends = false }, "suspended-reader"));
        Assert.Equal(HttpStatusCode.OK, write.StatusCode);
    }

    [Fact]
    public async Task Anonymous_hourly_budget_is_shared_across_events_and_does_not_limit_signed_in_viewers()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(_ => { });
        using var client = host.CreateClient();
        var first = await Create(client, "First event", TestData.Now + Duration.FromMinutes(5));
        var second = await Create(client, "Second event", TestData.Now + Duration.FromMinutes(10));
        for (var i = 0; i < 30; i++)
            await Post(client, first, "page", Guid.NewGuid().ToString());

        await Post(client, second, "page", Guid.NewGuid().ToString(), expected: HttpStatusCode.TooManyRequests);
        await Post(client, second, "page", null, "signed-in-reader");
        Assert.Equal(30, await Count(first));
        Assert.Equal(1, await Count(second));
    }

    [Fact]
    public async Task Popularity_caps_anonymous_points_and_retention_keeps_rows_at_the_cutoff()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(_ => { });
        using var client = host.CreateClient();
        var early = await Create(client, "Earlier event", TestData.Now + Duration.FromMinutes(5));
        var late = await Create(client, "Later event", TestData.Now + Duration.FromMinutes(10));
        for (var i = 0; i < 10; i++)
            await Post(client, early, "page", Guid.NewGuid().ToString());
        for (var i = 0; i < 12; i++)
            await Post(client, late, "page", Guid.NewGuid().ToString());

        Assert.Equal(new[] { early, late }, await List());
        await Post(client, late, "preview", null, "signed-in-reader");
        Assert.Equal(new[] { late, early }, await List());

        var cutoff = TestData.Now - Duration.FromDays(EventViewRetention.DefaultRetentionDays);
        var deleted = await factory.WithDb(async db =>
        {
            var old = db.Set<EventView>().Where(row => row.EventId == early);
            await old.ExecuteUpdateAsync(setters => setters.SetProperty(row => row.CreatedAt, cutoff - Duration.FromDays(1)));
            var kept = await old.Select(row => row.Id).FirstAsync();
            await old.Where(row => row.Id == kept)
                .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.CreatedAt, cutoff));
            return await EventViewRetention.DeleteExpiredAsync(db, cutoff, CancellationToken.None);
        });
        Assert.Equal(9, deleted);
        Assert.Equal(1, await Count(early));
        Assert.Equal(13, await Count(late));

        async Task<Guid[]> List()
        {
            using var response = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}&sort=popular"));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.Read<EventMapResponse>())!.Items.Select(item => item.Id).ToArray();
        }
    }

    private static async Task Join(HttpClient client, Guid id, string user)
    {
        using var response = await client.SendAsync(ApiJson.Post($"/v1/events/{id}/attendance", new { }, user));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private Task<int> Count(Guid id) =>
        factory.WithDb(db => db.Set<EventView>().CountAsync(row => row.EventId == id));

    private static async Task Post(HttpClient client, Guid id, string? kind, string? key, string? user = null,
        string? shareToken = null, HttpStatusCode expected = HttpStatusCode.NoContent)
    {
        using var response = await client.SendAsync(ApiJson.Post($"/v1/events/{id}/views", new { kind, viewerKey = key, shareToken }, user));
        Assert.Equal(expected, response.StatusCode);
    }

    private static async Task<Guid> Create(HttpClient client, string title, Instant start, EventVisibility visibility = EventVisibility.Public)
    {
        using var response = await client.SendAsync(ApiJson.Post("/v1/events", new CreateEventRequest
        {
            Title = title,
            StartAt = start.ToDateTimeOffset(),
            EndAt = (start + Duration.FromHours(2)).ToDateTimeOffset(),
            TimeZoneId = "Europe/Tallinn",
            Address = "Tallinn",
            Longitude = TestData.InsideLng,
            Latitude = TestData.InsideLat,
            Visibility = visibility,
            ApprovalMode = ApprovalMode.Open,
            Tags = [EventTag.Music],
        }, "host"));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.Read<EventResponse>())!.Id;
    }
}
