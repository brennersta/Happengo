using Happengo.Api.Attendance;
using Happengo.Api.Moderation;
using Happengo.Api.Reports;
using Microsoft.AspNetCore.Hosting;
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
    public async Task Photo_deletion_resolves_reports_and_keeps_the_same_not_found_problem_for_unauthorized_callers()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var id = await CreateEvent(client);
        using var upload = Upload(id, Image(SKEncodedImageFormat.Jpeg), "owner");
        using var uploaded = await client.SendAsync(upload);
        var photo = Assert.Single((await uploaded.Content.Read<EventResponse>())!.Photos);
        var path = $"/v1/events/{id}/photos/{photo.Id}";
        using var denied = await client.SendAsync(ApiJson.Delete(path, "stranger"));
        Assert.Equal(HttpStatusCode.NotFound, denied.StatusCode);
        Assert.Contains("photo_not_found", await denied.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        using var report = await client.SendAsync(ApiJson.Post("/v1/reports",
            new CreateReportRequest(ReportTargetType.Photo, photo.Id, ReportReason.SpamScam), "stranger"));
        Assert.Equal(HttpStatusCode.Created, report.StatusCode);

        using var deleted = await client.SendAsync(ApiJson.Delete(path, "owner"));
        Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
        using var missing = await client.SendAsync(ApiJson.Delete(path, "owner"));
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Contains("photo_not_found", await missing.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        var audit = await factory.WithDb(db => db.ModerationActions.SingleAsync(row => row.TargetId == photo.Id));
        Assert.Equal("delete_reported_photo", audit.Action);
        Assert.Equal(photo.UploadedByUserId, audit.ActorUserId);
        Assert.Contains($"{id:D}/{photo.Id:N}.jpg", audit.Reason, StringComparison.Ordinal);
        var resolved = await factory.WithDb(db => db.Reports.SingleAsync(row => row.TargetId == photo.Id));
        Assert.Equal("actioned", resolved.Resolution);
        Assert.NotNull(resolved.ResolvedAt);
        Assert.Equal(photo.UploadedByUserId, resolved.ResolvedBy);
    }

    [Fact]
    public async Task Organizer_can_choose_the_cover_used_by_the_map()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var id = await CreateEvent(client);
        var jpeg = Image(SKEncodedImageFormat.Jpeg);
        using var first = await client.SendAsync(Upload(id, jpeg, "owner"));
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        using var second = await client.SendAsync(Upload(id, jpeg, "owner"));
        Assert.Equal(HttpStatusCode.Created, second.StatusCode);
        var photos = (await second.Content.Read<EventResponse>())!.Photos;
        var path = $"/v1/events/{id}/photos/{photos[1].Id}/cover";
        using var denied = await client.SendAsync(ApiJson.Put(path, new { }, "stranger"));
        Assert.Equal(HttpStatusCode.NotFound, denied.StatusCode);
        using var chosen = await client.SendAsync(ApiJson.Put(path, new { }, "owner"));
        Assert.Equal(HttpStatusCode.OK, chosen.StatusCode);
        Assert.Equal(photos[1].Id, (await chosen.Content.Read<EventResponse>())!.Photos[0].Id);
        using var map = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}"));
        var result = Assert.Single((await map.Content.Read<EventMapResponse>())!.Items);
        Assert.Equal(photos[1].Id, Assert.Single(result.Photos).Id);
        Assert.Equal(2, result.PhotoCount);
    }

    [Fact]
    public async Task Map_signs_only_the_first_visible_photo_per_event_and_keeps_the_visible_count()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var ids = new[] { await CreateEvent(client), await CreateEvent(client) };
        var firstVisible = new Dictionary<Guid, Guid>();
        var jpeg = Image(SKEncodedImageFormat.Jpeg);
        foreach (var id in ids)
        {
            EventResponse? item = null;
            for (var index = 0; index < 3; index++)
            {
                using var upload = Upload(id, jpeg, "owner");
                using var response = await client.SendAsync(upload);
                Assert.Equal(HttpStatusCode.Created, response.StatusCode);
                item = await response.Content.Read<EventResponse>();
            }
            var hidden = item!.Photos[0].Id;
            firstVisible[id] = item.Photos[1].Id;
            await factory.WithDb(db => db.EventPhotos.Where(row => row.Id == hidden)
                .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.HiddenAt, TestData.Now)
                    .SetProperty(row => row.HideSource, "auto_reports")));
        }
        using var map = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}", "stranger"));
        Assert.Equal(HttpStatusCode.OK, map.StatusCode);
        var results = (await map.Content.Read<EventMapResponse>())!.Items;
        Assert.Equal(2, results.Count);
        foreach (var result in results)
        {
            Assert.Equal(2, result.PhotoCount);
            var cover = Assert.Single(result.Photos);
            Assert.Equal(firstVisible[result.Id], cover.Id);
            Assert.Equal(cover.ThumbUrl, result.CoverPhotoUrl);
        }
    }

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
            Assert.Equal(HttpStatusCode.OK, list.StatusCode);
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

    [Fact]
    public async Task Attendee_can_upload_inside_grace_period_and_delete_after_it_closes()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var id = await CreateEvent(client);
        using var joined = await client.SendAsync(ApiJson.Post($"/v1/events/{id}/attendance", new JoinEventRequest(null), "attendee"));
        Assert.Equal(HttpStatusCode.OK, joined.StatusCode);

        factory.Clock.Set(TestData.Now + Duration.FromHours(26) - Duration.FromMinutes(1));
        using var request = Upload(id, Image(SKEncodedImageFormat.Png), "attendee");
        using var uploaded = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Created, uploaded.StatusCode);
        var result = (await uploaded.Content.Read<EventResponse>())!;
        var photo = Assert.Single(result.Photos);
        Assert.True(photo.CanDelete);
        Assert.NotEqual(result.HostUserId, photo.UploadedByUserId);

        factory.Clock.Set(TestData.Now + Duration.FromHours(26) + Duration.FromSeconds(1));
        using var lateRequest = Upload(id, Image(SKEncodedImageFormat.Png), "attendee");
        using var late = await client.SendAsync(lateRequest);
        Assert.Equal(HttpStatusCode.Conflict, late.StatusCode);
        Assert.Contains("upload_window_closed", await late.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        using var recap = await client.SendAsync(ApiJson.Get($"/v1/events/{id}", "attendee"));
        Assert.False((await recap.Content.Read<EventResponse>())!.CanUploadPhotos);
        using var delete = await client.SendAsync(ApiJson.Delete($"/v1/events/{id}/photos/{photo.Id}", "attendee"));
        Assert.Equal(HttpStatusCode.OK, delete.StatusCode);
        Assert.Empty((await delete.Content.Read<EventResponse>())!.Photos);
    }

    [Fact]
    public async Task Suspension_hides_attendee_photos_from_other_readers_and_lifting_it_restores_them()
    {
        await factory.ResetAsync();
        using var moderatorHost = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = moderatorHost.CreateClient();
        var id = await CreateEvent(client);
        using var joined = await client.SendAsync(ApiJson.Post($"/v1/events/{id}/attendance", new JoinEventRequest(null), "attendee"));
        Assert.Equal(HttpStatusCode.OK, joined.StatusCode);

        using var request = Upload(id, Image(SKEncodedImageFormat.Jpeg), "attendee");
        using var uploaded = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Created, uploaded.StatusCode);
        var photo = Assert.Single((await uploaded.Content.Read<EventResponse>())!.Photos);

        using var suspended = await client.SendAsync(ApiJson.Post($"/v1/moderation/users/{photo.UploadedByUserId}/suspend",
            new SuspendUserRequest("Confirmed abuse"), "moderator"));
        Assert.Equal(HttpStatusCode.OK, suspended.StatusCode);
        Assert.Empty((await Read("stranger")).Photos);
        Assert.Equal(ModerationState.Hidden, Assert.Single((await Read("owner")).Photos).ModerationState);
        var own = await Read("attendee");
        Assert.Single(own.Photos);
        Assert.False(own.CanUploadPhotos);

        using var lifted = await client.SendAsync(ApiJson.Post($"/v1/moderation/users/{photo.UploadedByUserId}/unsuspend",
            new ModerationActionRequest("Reviewed"), "moderator"));
        Assert.Equal(HttpStatusCode.OK, lifted.StatusCode);
        Assert.Equal(photo.Id, Assert.Single((await Read("stranger")).Photos).Id);

        async Task<EventResponse> Read(string subject)
        {
            using var response = await client.SendAsync(ApiJson.Get($"/v1/events/{id}", subject));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.Read<EventResponse>())!;
        }
    }

    [Fact]
    public async Task Photo_reports_hide_the_cover_and_dismissal_restores_it()
    {
        await factory.ResetAsync();
        using var moderatorHost = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = moderatorHost.CreateClient();
        var id = await CreateEvent(client);
        using var upload = Upload(id, Image(SKEncodedImageFormat.Jpeg), "owner");
        using var uploaded = await client.SendAsync(upload);
        Assert.Equal(HttpStatusCode.Created, uploaded.StatusCode);
        var photo = Assert.Single((await uploaded.Content.Read<EventResponse>())!.Photos);

        using var own = await client.SendAsync(ApiJson.Post("/v1/reports",
            new CreateReportRequest(ReportTargetType.Photo, photo.Id, ReportReason.SpamScam), "owner"));
        Assert.Equal(HttpStatusCode.Forbidden, own.StatusCode);
        for (var index = 0; index < 3; index++)
        {
            using var report = await client.SendAsync(ApiJson.Post("/v1/reports",
                new CreateReportRequest(ReportTargetType.Photo, photo.Id, ReportReason.SpamScam), $"photo-reporter-{index}"));
            Assert.Equal(HttpStatusCode.Created, report.StatusCode);
        }

        using var stranger = await client.SendAsync(ApiJson.Get($"/v1/events/{id}", "stranger"));
        var publicEvent = (await stranger.Content.Read<EventResponse>())!;
        Assert.Empty(publicEvent.Photos);
        Assert.Equal(0, publicEvent.PhotoCount);
        Assert.Null(publicEvent.CoverPhotoUrl);
        using var owner = await client.SendAsync(ApiJson.Get($"/v1/events/{id}", "owner"));
        Assert.Equal(ModerationState.UnderReview, Assert.Single((await owner.Content.Read<EventResponse>())!.Photos).ModerationState);

        using var queue = await client.SendAsync(ApiJson.Get("/v1/moderation/queue?type=photo", "moderator"));
        var row = Assert.Single((await queue.Content.Read<ModerationQueueResponse>())!.Items);
        Assert.Equal(photo.UploadedByUserId, row.Subject!.UserId);
        Assert.NotNull(row.Photo?.Url);
        Assert.DoesNotContain("photo-reporter-", await queue.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        using var summary = await client.SendAsync(ApiJson.Get("/v1/moderation/summary", "moderator"));
        Assert.Equal(new ModerationSummaryResponse(1, 1, 0), await summary.Content.Read<ModerationSummaryResponse>());
        using var dismiss = await client.SendAsync(ApiJson.Post($"/v1/moderation/photos/{photo.Id}/dismiss",
            new ModerationActionRequest("Photo reviewed"), "moderator"));
        Assert.Equal(HttpStatusCode.OK, dismiss.StatusCode);
        using var restored = await client.SendAsync(ApiJson.Get($"/v1/events/{id}", "stranger"));
        Assert.Equal(photo.Id, Assert.Single((await restored.Content.Read<EventResponse>())!.Photos).Id);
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
    public void Jpeg_orientation_is_applied_and_metadata_is_removed()
    {
        var result = PhotoEncoder.Encode(JpegWithExif());
        Assert.NotNull(result);
        Assert.Equal(400, result.Width);
        Assert.Equal(800, result.Height);
        Assert.Equal(-1, result.Full.AsSpan().IndexOf("Exif"u8));
        using var thumb = SKBitmap.Decode(result.Thumbnail);
        Assert.Equal(240, thumb.Width);
        Assert.Equal(480, thumb.Height);
    }

    [Fact]
    public void Avatar_is_square_and_strips_exif_from_both_renditions()
    {
        var result = PhotoEncoder.EncodeAvatar(JpegWithExif());
        Assert.NotNull(result);
        foreach (var (bytes, size) in new[] { (result.Full, 512), (result.Thumbnail, 128) })
        {
            Assert.Equal(-1, bytes.AsSpan().IndexOf("Exif"u8));
            using var image = SKBitmap.Decode(bytes);
            Assert.Equal(size, image.Width);
            Assert.Equal(size, image.Height);
        }
    }

    private static byte[] JpegWithExif()
    {
        using var original = new SKBitmap(800, 400);
        original.Erase(SKColors.Red);
        using var jpeg = original.Encode(SKEncodedImageFormat.Jpeg, 82);
        var source = jpeg.ToArray();
        // Little-endian TIFF IFD with orientation 6 and a GPS IFD pointer.
        var exif = Convert.FromHexString("45786966000049492A0008000000020012010300010000000600000025880400010000002600000000000000000000000000");
        return [.. source[..2], 0xff, 0xe1, 0, (byte)(exif.Length + 2), .. exif, .. source[2..]];

    }

    [Fact]
    public void Read_url_expiry_is_stable_inside_a_fifteen_minute_slot()
    {
        var slot = Instant.FromUtc(2026, 12, 2, 10, 0);
        Assert.Equal(EventPhotoAccess.SlotExpiry(slot), EventPhotoAccess.SlotExpiry(slot + Duration.FromMinutes(14)));
        Assert.NotEqual(EventPhotoAccess.SlotExpiry(slot), EventPhotoAccess.SlotExpiry(slot + Duration.FromMinutes(15)));
        Assert.Equal(slot.ToDateTimeOffset().AddMinutes(30), EventPhotoAccess.SlotExpiry(slot));
    }
}
