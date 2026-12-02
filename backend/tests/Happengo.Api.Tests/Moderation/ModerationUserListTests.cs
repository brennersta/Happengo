using System.Net;
using System.Text.Json;
using Happengo.Api.Events;
using Happengo.Api.Identity;
using Happengo.Api.Moderation;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;
using NetTopologySuite.Geometries;
using NodaTime;

namespace Happengo.Api.Tests.Moderation;

public sealed class ModerationUserListTests(ApiFactory factory) : IntegrationTest
{
    private const string Path = "/v1/moderation/users";

    [Fact]
    public async Task Directory_requires_moderation_and_searches_names_only()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = host.CreateClient();
        using var anonymous = await client.SendAsync(ApiJson.Get(Path));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        using var nonModerator = await client.SendAsync(ApiJson.Get(Path, "reader"));
        Assert.Equal(HttpStatusCode.NotFound, nonModerator.StatusCode);

        var owner = Account("secret-subject", "Tallinn Host");
        owner.Email = "hidden-email@example.org";
        owner.SuspendedAt = TestData.Now - Duration.FromHours(1);
        owner.SuspendedUntil = TestData.Now + Duration.FromHours(1);
        var other = Account("nameless", null);
        await factory.WithDb(async db =>
        {
            db.AddRange(owner, other);
            db.AddRange(OwnedEvent(owner.Id, elapsed: true), OwnedEvent(owner.Id, cancelled: true),
                OwnedEvent(owner.Id, hidden: true), OwnedEvent(other.Id));
            await db.SaveChangesAsync();
            return true;
        });

        using var search = await client.SendAsync(ApiJson.Get(Path + "?query=%20tALLINN%20", "moderator"));
        search.EnsureSuccessStatusCode();
        Assert.True(search.Headers.CacheControl?.NoStore);
        var result = (await search.Content.Read<ModerationUsersResponse>())!;
        var item = Assert.Single(result.Items);
        Assert.Equal(owner.Id, item.UserId);
        Assert.Equal(3, item.HostedEventCount);
        Assert.True(item.IsSuspended);
        using var json = JsonDocument.Parse(await search.Content.ReadAsStringAsync());
        var properties = json.RootElement.GetProperty("items")[0].EnumerateObject().Select(property => property.Name);
        Assert.Empty(properties.Intersect(["email", "issuer", "subject", "lastSeenAt"]));

        foreach (var query in new[] { "hidden-email", "secret-subject", "%25", "nameless" })
        {
            using var response = await client.SendAsync(ApiJson.Get(Path + "?query=" + query, "moderator"));
            Assert.Empty((await response.Content.Read<ModerationUsersResponse>())!.Items);
        }

        factory.Clock.Set(TestData.Now + Duration.FromHours(2));
        using var afterExpiry = await client.SendAsync(ApiJson.Get(Path + "?query=Tallinn", "moderator"));
        Assert.False(Assert.Single((await afterExpiry.Content.Read<ModerationUsersResponse>())!.Items).IsSuspended);
    }

    [Fact]
    public async Task Directory_pages_stably_with_unnamed_users_last()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = host.CreateClient();
        var rows = Enumerable.Range(0, 52).Select(index => Account($"account-{index}", index == 51 ? null : "Same Name")).ToArray();
        await factory.WithDb(async db =>
        {
            db.AddRange(rows);
            await db.SaveChangesAsync();
            return true;
        });

        using var firstResponse = await client.SendAsync(ApiJson.Get(Path + "?query=%20", "moderator"));
        using var secondResponse = await client.SendAsync(ApiJson.Get(Path + "?page=2", "moderator"));
        var first = (await firstResponse.Content.Read<ModerationUsersResponse>())!;
        var second = (await secondResponse.Content.Read<ModerationUsersResponse>())!;
        Assert.Equal(50, first.PageSize);
        Assert.Equal(53, first.TotalCount);
        Assert.Equal(50, first.Items.Length);
        Assert.Equal(3, second.Items.Length);
        Assert.Empty(first.Items.Select(row => row.UserId).Intersect(second.Items.Select(row => row.UserId)));
        var all = first.Items.Concat(second.Items).ToArray();
        var names = all.Where(row => row.DisplayName == "Same Name").Select(row => row.UserId).ToArray();
        Assert.Equal(names.Order(), names);
        Assert.Null(all[^1].DisplayName);
        using var invalid = await client.SendAsync(ApiJson.Get(Path + "?page=0", "moderator"));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
    }

    private static User Account(string subject, string? name) => new()
    {
        Id = Guid.NewGuid(),
        Issuer = TestData.Issuer,
        Subject = subject,
        DisplayName = name,
        CreatedAt = TestData.Now,
    };

    private static Event OwnedEvent(Guid owner, bool elapsed = false, bool cancelled = false, bool hidden = false) => new()
    {
        Id = Guid.NewGuid(),
        OwnerId = owner,
        Title = "Event",
        ShareTokenHash = System.Security.Cryptography.RandomNumberGenerator.GetBytes(32),
        StartAt = TestData.Now + Duration.FromHours(elapsed ? -3 : 1),
        EndAt = TestData.Now + Duration.FromHours(elapsed ? -1 : 2),
        CreatedAt = TestData.Now - Duration.FromDays(2),
        UpdatedAt = TestData.Now,
        TimeZoneId = "Europe/Tallinn",
        Location = new Point(TestData.InsideLng, TestData.InsideLat) { SRID = 4326 },
        Address = "Tallinn",
        Tags = [EventTag.Music],
        CancelledAt = cancelled ? TestData.Now : null,
        HiddenAt = hidden ? TestData.Now : null,
        HideSource = hidden ? "moderator" : null,
    };
}
