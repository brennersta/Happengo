using System.Net;
using System.Text.Json;
using Happengo.Api.Events;
using Happengo.Api.Media;
using Happengo.Api.Tests.Support;
using NodaTime;

namespace Happengo.Api.Tests.Events;

public sealed class EventCoverTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Owner_can_upload_replace_and_remove_and_public_readers_can_see_cover()
    {
        await factory.ResetAsync();
        var id = await SeedAsync();
        using var client = factory.CreateClient();
        var path = CoverPath(id);
        var first = await UploadAsync(client, path);
        var confirmed = await ConfirmAsync(client, path, first);
        Assert.Equal($"https://photos.invalid/read/{first}", confirmed.CoverPhotoUrl);

        var publicEvent = await client.GetAsync($"/v1/events/{id}");
        Assert.Equal(HttpStatusCode.OK, publicEvent.StatusCode);
        Assert.Equal(confirmed.CoverPhotoUrl, (await publicEvent.Content.Read<EventResponse>())!.CoverPhotoUrl);

        var second = await UploadAsync(client, path);
        var replaced = await ConfirmAsync(client, path, second);
        Assert.Equal($"https://photos.invalid/read/{second}", replaced.CoverPhotoUrl);
        Assert.Null(await factory.Photos.GetPropertiesAsync(first, default));

        var removed = await client.SendAsync(ApiJson.Delete(path, "owner"));
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        using var json = JsonDocument.Parse(await removed.Content.ReadAsStringAsync());
        Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("coverPhotoUrl").ValueKind);
        Assert.Null(await factory.Photos.GetPropertiesAsync(second, default));
    }

    [Theory]
    [InlineData(null, HttpStatusCode.Unauthorized)]
    [InlineData("other", HttpStatusCode.NotFound)]
    public async Task Non_owner_cannot_mutate(string? subject, HttpStatusCode expected)
    {
        await factory.ResetAsync();
        var id = await SeedAsync();
        using var client = factory.CreateClient();
        var path = CoverPath(id);
        Assert.Equal(expected, (await client.SendAsync(ApiJson.Post($"{path}/upload-url", new { contentType = "image/jpeg" }, subject))).StatusCode);
        Assert.Equal(expected, (await client.SendAsync(ApiJson.Post($"{path}/confirm", new { blobName = "unowned" }, subject))).StatusCode);
        Assert.Equal(expected, (await client.SendAsync(ApiJson.Delete(path, subject))).StatusCode);
    }

    [Fact]
    public async Task Confirm_rejects_wrong_prefix_missing_blob_and_invalid_properties()
    {
        await factory.ResetAsync();
        var id = await SeedAsync();
        using var client = factory.CreateClient();
        var path = CoverPath(id);
        var wrongPrefix = $"{Guid.NewGuid():D}/{Guid.NewGuid():N}.jpg";
        factory.Photos.Seed(wrongPrefix, new EventPhotoProperties(100, "image/jpeg"));
        await ExpectInvalidAsync(wrongPrefix);
        Assert.NotNull(await factory.Photos.GetPropertiesAsync(wrongPrefix, default));

        var missing = $"{id:D}/{Guid.NewGuid():N}.jpg";
        await ExpectInvalidAsync(missing);

        foreach (var properties in new[] { new EventPhotoProperties(100, "image/gif"), new EventPhotoProperties(5 * 1024 * 1024 + 1, "image/jpeg") })
        {
            var name = await UploadAsync(client, path);
            factory.Photos.Seed(name, properties);
            await ExpectInvalidAsync(name);
            Assert.Null(await factory.Photos.GetPropertiesAsync(name, default));
        }

        async Task ExpectInvalidAsync(string blobName)
        {
            var response = await client.SendAsync(ApiJson.Post($"{path}/confirm", new { blobName }, "owner"));
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Ended_or_cancelled_events_reject_cover_changes_and_keep_the_photo(bool cancel)
    {
        await factory.ResetAsync();
        var id = await SeedAsync();
        using var client = factory.CreateClient();
        var path = CoverPath(id);
        var name = await UploadAsync(client, path);
        var confirmed = await ConfirmAsync(client, path, name);
        if (cancel)
        {
            var response = await client.SendAsync(ApiJson.Post($"/v1/events/{id}/cancel", new { }, "owner"));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal(confirmed.CoverPhotoUrl, (await response.Content.Read<EventResponse>())!.CoverPhotoUrl);
        }
        else
        {
            factory.Clock.Set(TestData.Now + Duration.FromHours(3));
        }

        Assert.Equal(HttpStatusCode.Conflict, (await client.SendAsync(ApiJson.Post($"{path}/upload-url", new { contentType = "image/jpeg" }, "owner"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.SendAsync(ApiJson.Post($"{path}/confirm", new { blobName = name }, "owner"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.SendAsync(ApiJson.Delete(path, "owner"))).StatusCode);
        Assert.NotNull(await factory.Photos.GetPropertiesAsync(name, default));
    }

    [Fact]
    public async Task Anonymous_share_link_reader_can_see_an_unlisted_cover_but_direct_read_is_hidden()
    {
        await factory.ResetAsync();
        var id = await SeedAsync(EventVisibility.Unlisted);
        using var client = factory.CreateClient();
        var path = CoverPath(id);
        var name = await UploadAsync(client, path);
        var confirmed = await ConfirmAsync(client, path, name);

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/v1/events/{id}")).StatusCode);
        var token = Uri.EscapeDataString(EventReadTests.IssuedShareTokens[id]);
        var shared = await client.GetAsync($"/v1/events/shared/{token}");
        Assert.Equal(HttpStatusCode.OK, shared.StatusCode);
        Assert.Equal(confirmed.CoverPhotoUrl, (await shared.Content.Read<EventResponse>())!.CoverPhotoUrl);
    }

    [Fact]
    public async Task List_still_returns_every_event_if_one_cover_url_fails()
    {
        await factory.ResetAsync();
        var ids = await factory.WithDb(async db =>
        {
            var owner = EventReadTests.NewUser("owner");
            db.Users.Add(owner);
            var events = Enumerable.Range(0, 2).Select(index => EventReadTests.NewEvent(owner.Id,
                $"Cover {index}", EventVisibility.Public, TestData.Now + Duration.FromHours(1),
                TestData.Now + Duration.FromHours(2))).ToArray();
            foreach (var row in events)
            {
                row.CoverBlobName = $"{row.Id:D}/test.jpg";
            }
            db.Events.AddRange(events);
            await db.SaveChangesAsync();
            return events.Select(row => row.Id).ToArray();
        });
        factory.Photos.FailingReadBlob = $"{ids[0]:D}/test.jpg";
        using var client = factory.CreateClient();
        using var response = await client.GetAsync($"/v1/events?bbox={TestData.Bbox}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = (await response.Content.Read<EventMapResponse>())!;
        Assert.Equal(2, page.Items.Count);
        Assert.Null(page.Items.Single(row => row.Id == ids[0]).CoverPhotoUrl);
        Assert.Equal($"https://photos.invalid/read/{ids[1]:D}/test.jpg", page.Items.Single(row => row.Id == ids[1]).CoverPhotoUrl);
    }

    private static string CoverPath(Guid id) => $"/v1/media/events/{id}/cover";

    private async Task<Guid> SeedAsync(EventVisibility visibility = EventVisibility.Public) =>
        await factory.WithDb(async db =>
        {
            var owner = EventReadTests.NewUser("owner");
            var row = EventReadTests.NewEvent(owner.Id, "Cover event", visibility,
                TestData.Now + Duration.FromHours(1), TestData.Now + Duration.FromHours(2));
            db.Users.Add(owner);
            db.Events.Add(row);
            await db.SaveChangesAsync();
            return row.Id;
        });

    private async Task<string> UploadAsync(HttpClient client, string path)
    {
        var response = await client.SendAsync(ApiJson.Post($"{path}/upload-url", new { contentType = "image/jpeg" }, "owner"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var grant = (await response.Content.Read<CoverUploadResponse>())!;
        Assert.Equal("BlockBlob", grant.Headers["x-ms-blob-type"]);
        Assert.Equal("image/jpeg", grant.Headers["Content-Type"]);
        Assert.EndsWith(".jpg", grant.BlobName);
        factory.Photos.Seed(grant.BlobName, new EventPhotoProperties(100, "image/jpeg"));
        return grant.BlobName;
    }

    private static async Task<EventResponse> ConfirmAsync(HttpClient client, string path, string blobName)
    {
        var response = await client.SendAsync(ApiJson.Post($"{path}/confirm", new { blobName }, "owner"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.Read<EventResponse>())!;
    }
}
