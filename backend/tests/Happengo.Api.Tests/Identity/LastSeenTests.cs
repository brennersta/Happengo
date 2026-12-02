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
}
