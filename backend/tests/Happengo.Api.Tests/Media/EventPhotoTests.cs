using System.Net;
using Happengo.Api.Events;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Media;
using Happengo.Api.Tests.Support;
using Microsoft.EntityFrameworkCore;
using NodaTime;
using SkiaSharp;

namespace Happengo.Api.Tests.Media;

public sealed class EventPhotoTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Host_can_upload_replace_and_reorder_ten_photos_without_rate_limiting()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var id = await CreateEvent(client);
        var jpeg = Image(SKEncodedImageFormat.Jpeg);
        var ids = new List<Guid>();

        for (var batch = 0; batch < 2; batch++)
        {
            for (var index = 0; index < 10; index++)
            {
                using var upload = Upload(id, jpeg, "owner");
                using var response = await client.SendAsync(upload);
                Assert.Equal(HttpStatusCode.Created, response.StatusCode);
                var result = (await response.Content.Read<EventResponse>())!;
                Assert.Equal(index + 1, result.PhotoCount);
                Assert.Equal(index + 1, result.Photos.Count);
                ids.Add(result.Photos[^1].Id);
                Assert.Equal(1600, result.Photos[^1].Width);
            }

            using var overflowRequest = Upload(id, jpeg, "owner");
            using var overflow = await client.SendAsync(overflowRequest);
            Assert.Equal(HttpStatusCode.Conflict, overflow.StatusCode);

            using var list = await client.SendAsync(ApiJson.Get("/v1/events/mine?scope=hosting", "owner"));
            var item = Assert.Single((await list.Content.Read<EventMapResponse>())!.Items);
            Assert.Equal(10, item.PhotoCount);
            Assert.Single(item.Photos);

            foreach (var photoId in ids)
            {
                using var response = await client.SendAsync(ApiJson.Delete($"/v1/events/{id}/photos/{photoId}", "owner"));
                Assert.Equal(HttpStatusCode.OK, response.StatusCode);
                Assert.Null(factory.Photos.ReadBytes($"{id:D}/{photoId:N}.jpg"));
                Assert.Null(factory.Photos.ReadBytes($"{id:D}/{photoId:N}_t.jpg"));
            }
            ids.Clear();
            Assert.Equal(0, await factory.WithDb(db => db.EventPhotos.CountAsync()));
        }
    }

    [Fact]
    public async Task Upload_checks_participation_and_content_and_honors_host_settings()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var id = await CreateEvent(client);
        using var strangerRequest = Upload(id, Image(SKEncodedImageFormat.Png), "stranger");
        using var stranger = await client.SendAsync(strangerRequest);
        Assert.Equal(HttpStatusCode.Forbidden, stranger.StatusCode);
        Assert.Contains("not_participant", await stranger.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        using var spoofRequest = Upload(id, "not a photo"u8.ToArray(), "owner");
        using var spoof = await client.SendAsync(spoofRequest);
        Assert.Equal(HttpStatusCode.BadRequest, spoof.StatusCode);

        using var goodRequest = Upload(id, Image(SKEncodedImageFormat.Webp), "owner");
        using var good = await client.SendAsync(goodRequest);
        Assert.Equal(HttpStatusCode.Created, good.StatusCode);
        var photo = Assert.Single((await good.Content.Read<EventResponse>())!.Photos);
        var bytes = factory.Photos.ReadBytes($"{id:D}/{photo.Id:N}_t.jpg");
        using var thumbnail = SKBitmap.Decode(bytes);
        Assert.Equal(480, thumbnail.Width);

        using var settings = await client.SendAsync(ApiJson.Put($"/v1/events/{id}/settings", new UpdateEventSettingsRequest(false, false), "owner"));
        Assert.Equal(HttpStatusCode.OK, settings.StatusCode);
        using var hidden = await client.SendAsync(ApiJson.Get($"/v1/events/{id}", "stranger"));
        var result = (await hidden.Content.Read<EventResponse>())!;
        Assert.Empty(result.Photos);
        Assert.Null(result.CoverPhotoUrl);
        Assert.Equal(0, result.PhotoCount);

        using var disabledRequest = Upload(id, Image(SKEncodedImageFormat.Png), "owner");
        using var disabled = await client.SendAsync(disabledRequest);
        Assert.Equal(HttpStatusCode.Conflict, disabled.StatusCode);
        Assert.Contains("photos_disabled", await disabled.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }

    private static async Task<Guid> CreateEvent(HttpClient client)
    {
        using var response = await client.SendAsync(ApiJson.Post("/v1/events", new CreateEventRequest
        {
            Title = "Gallery test",
            StartAt = TestData.Now.ToDateTimeOffset().AddHours(1),
            EndAt = TestData.Now.ToDateTimeOffset().AddHours(2),
            Address = "Tallinn",
            Longitude = 24.75,
            Latitude = 59.43,
            TimeZoneId = "Europe/Tallinn",
            Visibility = EventVisibility.Public,
            ApprovalMode = ApprovalMode.Open,
            Tags = [EventTag.Music],
        }, "owner"));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.Read<EventResponse>())!.Id;
    }

    private static HttpRequestMessage Upload(Guid id, byte[] bytes, string subject)
    {
        var request = ApiJson.Post($"/v1/events/{id}/photos", new { }, subject);
        request.Content?.Dispose();
        var content = new MultipartFormDataContent();
        content.Add(new ByteArrayContent(bytes), "file", "fixture.jpg");
        request.Content = content;
        return request;
    }

    private static byte[] Image(SKEncodedImageFormat format)
    {
        using var image = new SKBitmap(1800, 900);
        image.Erase(SKColors.Blue);
        using var encoded = image.Encode(format, 82);
        return encoded.ToArray();
    }
}

public sealed class PhotoEncoderTests
{
    [Fact]
    public void Read_url_expiry_is_stable_inside_a_fifteen_minute_slot()
    {
        var slot = Instant.FromUtc(2026, 12, 2, 10, 0);
        Assert.Equal(EventPhotoAccess.SlotExpiry(slot), EventPhotoAccess.SlotExpiry(slot + Duration.FromMinutes(14)));
        Assert.NotEqual(EventPhotoAccess.SlotExpiry(slot), EventPhotoAccess.SlotExpiry(slot + Duration.FromMinutes(15)));
        Assert.Equal(slot.ToDateTimeOffset().AddMinutes(30), EventPhotoAccess.SlotExpiry(slot));
    }
}
