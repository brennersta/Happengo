using System.Net;
using Happengo.Api.Identity.Profile;
using Happengo.Api.Moderation;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;

namespace Happengo.Api.Tests.Identity;

public sealed class VerificationTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Moderator_verification_gates_the_profile_and_preserves_information_when_removed()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = host.CreateClient();
        using var account = await client.SendAsync(ApiJson.Get("/v1/me", "venue"));
        var id = (await account.Content.Read<ProfileResponse>())!.Id;
        using var moderator = await client.SendAsync(ApiJson.Get("/v1/me", "moderator"));
        var moderatorId = (await moderator.Content.Read<ProfileResponse>())!.Id;
        var endpoint = $"/v1/moderation/users/{id}";
        var profile = $"/v1/users/{id}";
        var verification = new VerifyProfileRequest("business", " Restaurant ", "Checked the business.");

        using var before = await client.SendAsync(ApiJson.Get(profile));
        Assert.Equal(HttpStatusCode.NotFound, before.StatusCode);
        using var forbidden = await client.SendAsync(ApiJson.Post($"{endpoint}/verify", verification, "venue"));
        Assert.Equal(HttpStatusCode.NotFound, forbidden.StatusCode);
        using var self = await client.SendAsync(ApiJson.Post($"/v1/moderation/users/{moderatorId}/verify", verification, "moderator"));
        Assert.Equal(HttpStatusCode.Conflict, self.StatusCode);
        using var invalid = await client.SendAsync(ApiJson.Post($"{endpoint}/verify", verification with { Label = "example.org" }, "moderator"));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);

        var info = new ProfileInfoRequest("Venue information", "restaurant", "https://example.org", ["https://example.org"], "Tallinn");
        using var notVerified = await client.SendAsync(ApiJson.Put("/v1/me/profile-info", info, "venue"));
        Assert.Equal(HttpStatusCode.Conflict, notVerified.StatusCode);
        Assert.Contains("not_verified", await notVerified.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        using var verify = await client.SendAsync(ApiJson.Post($"{endpoint}/verify", verification, "moderator"));
        Assert.Equal(HttpStatusCode.OK, verify.StatusCode);
        using var set = await client.SendAsync(ApiJson.Put("/v1/me/profile-info", info, "venue"));
        Assert.Equal(HttpStatusCode.OK, set.StatusCode);
        using var visible = await client.SendAsync(ApiJson.Get(profile));
        Assert.Equal(HttpStatusCode.OK, visible.StatusCode);
        var publicProfile = (await visible.Content.Read<PublicProfileResponse>())!;
        Assert.Equal("Restaurant", publicProfile.Verification?.Label);
        Assert.Equal(info.Bio, publicProfile.Bio);
        Assert.DoesNotContain("lastSeenAt", await visible.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        Assert.DoesNotContain("email", await visible.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);

        using var edited = await client.SendAsync(ApiJson.Post($"{endpoint}/verify", verification with { Label = "Venue" }, "moderator"));
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        using var removed = await client.SendAsync(ApiJson.Post($"{endpoint}/unverify", new ModerationActionRequest("Removed badge"), "moderator"));
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        using var after = await client.SendAsync(ApiJson.Get(profile, "venue"));
        Assert.Null((await after.Content.Read<PublicProfileResponse>())!.Bio);
        using var restored = await client.SendAsync(ApiJson.Post($"{endpoint}/verify", verification, "moderator"));
        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        using var restoredProfile = await client.SendAsync(ApiJson.Get(profile));
        Assert.Equal(info.Bio, (await restoredProfile.Content.Read<PublicProfileResponse>())!.Bio);
        var actions = await factory.WithDb(db => db.ModerationActions.Where(row => row.TargetId == id)
            .Select(row => row.Action).ToListAsync());
        Assert.Equal(2, actions.Count(action => action == "verify_user"));
        Assert.Contains("update_verification", actions);
        Assert.Contains("unverify_user", actions);
    }
}
