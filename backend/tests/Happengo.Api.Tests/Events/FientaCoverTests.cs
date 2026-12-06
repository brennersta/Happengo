using Happengo.Api.Events.Imports;

namespace Happengo.Api.Tests.Events;

public sealed class FientaCoverTests
{
    private const string Listing = "https://fienta.com/example-event";

    [Fact]
    public void Rebuilds_the_Fienta_image_URL_from_the_organisation_file()
    {
        Assert.True(FientaCover.TryGetUrl(Listing,
            "https://fienta.com/cf/img/?width=690&format=webp&gcs=true&file=%2Forg%2F1234%2Fposter.webp", out var image));
        Assert.Equal("https://fienta.com/cf/img/?width=1070&format=jpeg&gcs=true&file=%2Forg%2F1234%2Fposter.webp",
            image!.AbsoluteUri);
    }

    [Theory]
    [InlineData("https://example.org/cf/img/?file=/org/1234/cover.jpg")]
    [InlineData("https://fienta.com/other?file=/org/1234/cover.jpg")]
    [InlineData("https://fienta.com/cf/img/?file=/org/1234/cover.jpg&file=/org/1234/other.jpg")]
    [InlineData("https://fienta.com/cf/img/?file=/org/1234/cover.svg")]
    public void Rejects_unsupported_cover_URLs(string url)
    {
        Assert.False(FientaCover.TryGetUrl(Listing, url, out _));
    }
}
