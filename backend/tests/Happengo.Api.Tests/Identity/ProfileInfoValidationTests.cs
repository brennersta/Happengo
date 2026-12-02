using Happengo.Api.Identity.Profile;

namespace Happengo.Api.Tests.Identity;

public sealed class ProfileInfoValidationTests
{
    [Theory]
    [InlineData("http://example.org")]
    [InlineData("https://person:password@example.org")]
    [InlineData("https://127.0.0.1")]
    [InlineData("https://[::1]")]
    [InlineData("/relative")]
    public void Invalid_sites_and_links_are_rejected(string value)
    {
        Assert.False(ProfileInfo.TryNormalize(new(null, null, value, null, null), out _));
        Assert.False(ProfileInfo.TryNormalize(new(null, null, null, [value], null), out _));
    }

    [Fact]
    public void Valid_categories_and_links_are_normalized()
    {
        var request = new ProfileInfoRequest("About\nthis venue", "restaurant", " HTTPS://Example.org ",
            ["https://EXAMPLE.org", "https://example.org/"], "Tallinn");
        Assert.True(ProfileInfo.TryNormalize(request, out var result));
        Assert.Equal("https://example.org/", result.WebsiteUrl);
        Assert.Equal(["https://example.org/"], result.Links!);
        Assert.False(ProfileInfo.TryNormalize(request with { Category = "unknown" }, out _));
        Assert.False(ProfileInfo.TryNormalize(request with { Bio = new string('x', 301) }, out _));
        Assert.False(ProfileInfo.TryNormalize(request with { PublicAddress = new string('x', 201) }, out _));
        Assert.False(ProfileInfo.TryNormalize(request with { Bio = "a\nb\nc\nd\ne\nf\ng" }, out _));
        Assert.False(ProfileInfo.TryNormalize(request with { Links = ["https://example.org", "https://example.org", "https://example.org", "https://example.org"] }, out _));
    }
}
