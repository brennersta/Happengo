using System.Net;
using Happengo.Api.Admin;
using Happengo.Api.Events;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;

namespace Happengo.Api.Tests.Admin;

public sealed class AdminStatsTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Moderator_gets_private_aggregate_counts_and_tallinn_days()
    {
        await factory.ResetAsync();
        using var moderatorHost = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = moderatorHost.CreateClient();
        using var anonymous = await client.SendAsync(ApiJson.Get("/v1/admin/stats"));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        using var stranger = await client.SendAsync(ApiJson.Get("/v1/admin/stats", "private-user"));
        Assert.Equal(HttpStatusCode.NotFound, stranger.StatusCode);
        using var empty = await client.SendAsync(ApiJson.Get("/v1/admin/stats", "moderator"));
        Assert.Equal(HttpStatusCode.OK, empty.StatusCode);
        var emptyStats = (await empty.Content.Read<AdminStatsResponse>())!;
        Assert.Equal(0, emptyStats.Events.Total);
        Assert.Equal(30, emptyStats.Events.CreatedPerDay.Count);
        Assert.All(emptyStats.Events.CreatedPerDay, day => Assert.Equal(0, day.Count));
        Assert.Null(emptyStats.Events.Duration.MedianMinutes);

        var start = TestData.Now.ToDateTimeOffset().AddHours(1);
        foreach (var minutes in new[] { 15, 16, 120 })
        {
            using var create = await client.SendAsync(ApiJson.Post("/v1/events", new CreateEventRequest
            {
                Title = "Private title",
                StartAt = start,
                EndAt = start.AddMinutes(minutes),
                TimeZoneId = "Europe/Tallinn",
                Address = "Tallinn",
                Longitude = 24.75,
                Latitude = 59.43,
                Tags = [EventTag.Music, EventTag.Food],
                ApprovalMode = ApprovalMode.Open,
                Visibility = EventVisibility.Unlisted,
            }, "private-user"));
            Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        }
        using var response = await client.SendAsync(ApiJson.Get("/v1/admin/stats", "moderator"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
        var stats = (await response.Content.Read<AdminStatsResponse>())!;
        Assert.Equal(2, stats.Users.Total);
        Assert.Equal(2, stats.ActiveUsers.Last15m);
        Assert.Equal(3, stats.Events.Total);
        Assert.Equal(3, stats.Events.CreatedPerDay[^1].Count);
        Assert.Equal(3, stats.Events.ByVisibility.Unlisted);
        Assert.Equal(10, stats.Events.ByTag.Count);
        Assert.Equal(3, stats.Events.ByTag.Single(row => row.Tag == EventTag.Music).Count);
        Assert.Equal(1, stats.Events.Duration.Buckets.Single(bucket => bucket.Key == "le15").Count);
        Assert.Equal(1, stats.Events.Duration.Buckets.Single(bucket => bucket.Key == "le30").Count);
        Assert.Equal(1, stats.Events.Duration.Buckets.Single(bucket => bucket.Key == "le120").Count);
        Assert.Equal(16, stats.Events.Duration.MedianMinutes);
        Assert.Equal(3, stats.Engagement.Attendances);
        Assert.Equal(1, stats.Engagement.AvgAttendancePerEvent);
        var json = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("private-user", json, StringComparison.Ordinal);
        Assert.DoesNotContain("Private title", json, StringComparison.Ordinal);
    }
}
