using System.Net;
using Happengo.Api.Identity.Profile;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using NodaTime;

namespace Happengo.Api.Tests.Identity;

public sealed class SuspensionTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Suspension_blocks_every_registered_write_except_profile_settings_deletes_and_moderator_routes()
    {
        await factory.ResetAsync();
        using var moderatorHost = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = moderatorHost.CreateClient();
        using var signedIn = await client.SendAsync(ApiJson.Get("/v1/me", "suspended"));
        var id = (await signedIn.Content.Read<ProfileResponse>())!.Id;
        var until = TestData.Now + Duration.FromHours(1);
        using var suspend = await client.SendAsync(ApiJson.Post($"/v1/moderation/users/{id}/suspend",
            new { reason = "Confirmed abuse", until = until.ToDateTimeOffset() }, "moderator"));
        Assert.Equal(HttpStatusCode.OK, suspend.StatusCode);

        var routes = moderatorHost.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith("/v1/", StringComparison.Ordinal) == true)
            .SelectMany(endpoint => (endpoint.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods ?? [])
                .Select(method => (endpoint.RoutePattern, Method: method)))
            .Where(route => route.Method is not ("GET" or "HEAD" or "OPTIONS"))
            .ToArray();
        Assert.NotEmpty(routes);
        foreach (var route in routes)
        {
            var path = System.Text.RegularExpressions.Regex.Replace(route.RoutePattern.RawText!, "\\{([^}:]+)(?::[^}]+)?\\}",
                match => match.Groups[1].Value == "target" ? "events" : Guid.Empty.ToString());
            var exempt = route.Method == "DELETE" || (route.Method == "PUT" && path.StartsWith("/v1/me/", StringComparison.Ordinal))
                || path.StartsWith("/v1/moderation/", StringComparison.Ordinal);
            using var request = ApiJson.Post(path, new { }, "suspended");
            request.Method = new HttpMethod(route.Method);
            using var response = await client.SendAsync(request);
            var body = await response.Content.ReadAsStringAsync();
            if (exempt)
                Assert.DoesNotContain("account_suspended", body, StringComparison.Ordinal);
            else
            {
                Assert.True(response.StatusCode == HttpStatusCode.Forbidden, $"{route.Method} {path}: {response.StatusCode}");
                Assert.Contains("account_suspended", body, StringComparison.Ordinal);
            }
        }

        using var profile = await client.SendAsync(ApiJson.Get("/v1/me", "suspended"));
        Assert.True((await profile.Content.Read<ProfileResponse>())!.IsSuspended);
        Assert.DoesNotContain("Confirmed abuse", await profile.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        factory.Clock.Set(until);
        using var expired = await client.SendAsync(ApiJson.Get("/v1/me", "suspended"));
        Assert.False((await expired.Content.Read<ProfileResponse>())!.IsSuspended);
    }
}
