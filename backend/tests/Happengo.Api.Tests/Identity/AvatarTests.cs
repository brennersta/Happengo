using System.Net;
using Happengo.Api.Identity.Profile;
using Happengo.Api.Tests.Support;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;

namespace Happengo.Api.Tests.Identity;

public sealed class AvatarTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Upload_replaces_the_square_renditions_and_deletes_old_blobs()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        using var bitmap = new SKBitmap(800, 400);
        using var image = SKImage.FromBitmap(bitmap);
        using var jpeg = image.Encode(SKEncodedImageFormat.Jpeg, 82);
        var bytes = jpeg.ToArray();

        using var rejected = await Upload("not a photo"u8.ToArray());
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        using var uploaded = await Upload(bytes);
        Assert.Equal(HttpStatusCode.NoContent, uploaded.StatusCode);
        var first = await Names();
        Assert.StartsWith("avatars/", first.AvatarBlobName, StringComparison.Ordinal);
        CheckSize(first.AvatarBlobName!, 512);
        CheckSize(first.AvatarThumbBlobName!, 128);
        using var response = await client.SendAsync(ApiJson.Get("/v1/me", "avatar-owner"));
        Assert.NotNull((await response.Content.Read<ProfileResponse>())!.AvatarUrl);

        using var replaced = await Upload(bytes);
        Assert.Equal(HttpStatusCode.NoContent, replaced.StatusCode);
        var second = await Names();
        Assert.NotEqual(first.AvatarBlobName, second.AvatarBlobName);
        Assert.Null(factory.Photos.ReadBytes(first.AvatarBlobName!));
        Assert.Null(factory.Photos.ReadBytes(first.AvatarThumbBlobName!));
        using var removed = await client.SendAsync(ApiJson.Delete("/v1/me/avatar", "avatar-owner"));
        Assert.Equal(HttpStatusCode.NoContent, removed.StatusCode);
        Assert.Null((await Names()).AvatarBlobName);
        Assert.Null(factory.Photos.ReadBytes(second.AvatarBlobName!));

        Task<HttpResponseMessage> Upload(byte[] content)
        {
            var request = ApiJson.Put("/v1/me/avatar", new { }, "avatar-owner");
            request.Content?.Dispose();
            var form = new MultipartFormDataContent();
            form.Add(new ByteArrayContent(content), "file", "avatar.jpg");
            request.Content = form;
            return client.SendAsync(request);
        }

        Task<Happengo.Api.Identity.User> Names() =>
            factory.WithDb(db => db.Users.SingleAsync(row => row.Subject == "avatar-owner"));

        void CheckSize(string name, int size)
        {
            using var rendition = SKBitmap.Decode(factory.Photos.ReadBytes(name));
            Assert.Equal(size, rendition.Width);
            Assert.Equal(size, rendition.Height);
        }
    }
}
