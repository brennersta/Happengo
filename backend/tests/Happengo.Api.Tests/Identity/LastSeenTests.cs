using System.Net;
using Happengo.Api.Tests.Support;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Tests.Identity;

public sealed class LastSeenTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Records_authenticated_activity_at_most_once_per_five_minutes()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var start = factory.Clock.GetCurrentInstant();

        async Task<Instant?> ReadLastSeen() => await factory.WithDb(db =>
            db.Users.Select(user => user.LastSeenAt).SingleAsync());

        using var first = await client.SendAsync(ApiJson.Get("/v1/me", "activity"));
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(start, await ReadLastSeen());

        factory.Clock.Set(start + Duration.FromMinutes(5));
        using var atBoundary = await client.SendAsync(ApiJson.Get("/v1/me", "activity"));
        Assert.Equal(HttpStatusCode.OK, atBoundary.StatusCode);
        Assert.Equal(start, await ReadLastSeen());

        var later = start + Duration.FromMinutes(6);
        factory.Clock.Set(later);
        using var anonymous = await client.SendAsync(ApiJson.Get("/v1/me"));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        Assert.Equal(start, await ReadLastSeen());

        using var authenticated = await client.SendAsync(ApiJson.Get("/v1/me", "activity"));
        Assert.Equal(HttpStatusCode.OK, authenticated.StatusCode);
        Assert.Equal(later, await ReadLastSeen());
    }
    [Fact]
    public async Task Last_seen_update_failure_does_not_fail_the_authenticated_request()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        using var first = await client.SendAsync(ApiJson.Get("/v1/me", "activity-failure"));
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        await factory.WithDb(db => db.Database.ExecuteSqlRawAsync("""
            CREATE FUNCTION reject_test_last_seen() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'test last_seen write failure'; END; $$;
            CREATE TRIGGER reject_test_last_seen_update BEFORE UPDATE OF last_seen_at ON users
                FOR EACH ROW EXECUTE FUNCTION reject_test_last_seen();
            """));
        try
        {
            factory.Clock.Set(TestData.Now + Duration.FromMinutes(6));
            using var response = await client.SendAsync(ApiJson.Get("/v1/me", "activity-failure"));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.DoesNotContain("lastSeenAt", await response.Content.ReadAsStringAsync(), StringComparison.Ordinal);
            Assert.Equal(TestData.Now, await factory.WithDb(db => db.Users.Select(user => user.LastSeenAt).SingleAsync()));
        }
        finally
        {
            await factory.WithDb(db => db.Database.ExecuteSqlRawAsync("""
                DROP TRIGGER reject_test_last_seen_update ON users;
                DROP FUNCTION reject_test_last_seen();
                """));
        }
    }

}
