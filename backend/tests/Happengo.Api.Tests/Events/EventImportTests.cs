using System.Net;
using Happengo.Api.Admin;
using Happengo.Api.Events;
using Happengo.Api.Events.Imports;
using Happengo.Api.Identity.Profile;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using SkiaSharp;
using NodaTime;

namespace Happengo.Api.Tests.Events;

public sealed class EventImportTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Admin_capability_is_separate_from_moderation()
    {
        await factory.ResetAsync();
        using var host = AdminHost();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        foreach (var request in new[]
        {
            ApiJson.Get("/v1/admin/imports"),
            ApiJson.Post("/v1/admin/imports", new[] { Valid() }),
            ApiJson.Post($"/v1/admin/imports/{id}/publish", new { }),
            ApiJson.Post($"/v1/admin/imports/{id}/reject", new { }),
        })
        {
            using (request)
            using (var response = await client.SendAsync(request))
                Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }

        Assert.Equal(HttpStatusCode.Forbidden, (await client.SendAsync(ApiJson.Get("/v1/admin/imports", "moderator"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.SendAsync(ApiJson.Post("/v1/admin/imports", new[] { Valid() }, "moderator"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.SendAsync(ApiJson.Post($"/v1/admin/imports/{id}/publish", new { }, "moderator"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.SendAsync(ApiJson.Post($"/v1/admin/imports/{id}/reject", new { }, "moderator"))).StatusCode);
        var moderator = await (await client.SendAsync(ApiJson.Get("/v1/me", "moderator"))).Content.Read<ProfileResponse>();
        Assert.True(moderator!.IsModerator);
        Assert.False(moderator.IsImportAdmin);
        var admin = await (await client.SendAsync(ApiJson.Get("/v1/me", "importer"))).Content.Read<ProfileResponse>();
        Assert.True(admin!.IsImportAdmin);
        Assert.False(admin.IsModerator);
    }

    [Fact]
    public async Task Allowlisted_service_can_only_upload_pending_imports_without_a_user_account()
    {
        await factory.ResetAsync();
        const string service = "test-importer@clients";
        using var host = factory.WithWebHostBuilder(builder => builder
            .UseSetting("Admin:ImportUserIds:0", service)
            .UseSetting("Admin:ImportUserIds:1", "human-importer")
            .UseSetting("Moderation:ModeratorUserIds:0", service));
        using var client = host.CreateClient();
        using var denied = await client.SendAsync(ApiJson.Post("/v1/admin/imports", new[] { Valid() }, "other-service@clients"));
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);

        using var uploaded = await client.SendAsync(ApiJson.Post("/v1/admin/imports", new[] { Valid() }, service));
        Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        var report = (await uploaded.Content.Read<EventImportReport>())!;
        var id = Assert.Single(report.Created).Id!.Value;
        using var pending = await client.SendAsync(ApiJson.Get("/v1/admin/imports", "human-importer"));
        Assert.Equal(HttpStatusCode.OK, pending.StatusCode);
        var item = Assert.Single((await pending.Content.Read<ImportedEventReview[]>())!);
        Assert.Equal(id, item.Id);
        Assert.Equal("pending", item.State);

        foreach (var request in new[]
        {
            ApiJson.Get("/v1/admin/imports", service),
            ApiJson.Post($"/v1/admin/imports/{id}/publish", new { }, service),
            ApiJson.Post($"/v1/admin/imports/{id}/reject", new { }, service),
            ApiJson.Get("/v1/admin/stats", service),
            ApiJson.Get("/v1/me", service),
        })
        {
            using (request)
            using (var response = await client.SendAsync(request))
                Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }

        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Get($"/v1/events/{id}"))).StatusCode);
        await factory.WithDb(async db =>
        {
            Assert.False(await db.Users.AnyAsync(user => user.Subject == service));
            var audit = await db.ModerationActions.SingleAsync(row => row.TargetId == id);
            Assert.Null(audit.ActorUserId);
            Assert.Equal("import_event", audit.Action);
            Assert.Equal("Imported for review by service", audit.Reason);
        });
    }

    [Fact]
    public async Task Import_validates_each_row_and_deduplicates_before_publication()
    {
        await factory.ResetAsync();
        using var host = AdminHost();
        using var client = host.CreateClient();
        var valid = Valid();
        var batch = new object[]
        {
            valid,
            valid with { Title = "A different title" },
            valid with { Title = "  Concerto   ao VIVO ", SourceUrl = "https://example.org/duplicate", Longitude = TestData.InsideLng + 0.0002 },
            valid with { SourceUrl = "https://example.org/separate", Longitude = TestData.InsideLng + 0.02 },
            valid with { SourceName = null },
            valid with { SourceUrl = "http://example.org/event" },
            valid with { Longitude = 181 },
            valid with { Latitude = null },
            valid with { EndAt = valid.StartAt },
            valid with { StartAt = valid.StartAt!.Value.AddDays(121), EndAt = valid.EndAt!.Value.AddDays(121) },
            valid with { Title = new string('a', 201) },
            valid with { Description = new string('a', 4001) },
            valid with { Tags = [] },
            valid with { Tags = [(EventTag)900] },
            valid with { OrganiserName = "person@example.org" },
            new { valid.Title, organiserEmail = "person@example.org" },
        };
        var report = await Import(client, batch);
        Assert.Equal(new[] { 0, 3 }, report.Created.Select(item => item.Index));
        Assert.Equal(new[] { 1, 2 }, report.Skipped.Select(item => item.Index));
        Assert.Contains("Source URL", report.Skipped[0].Reason);
        Assert.Contains("100 meters", report.Skipped[1].Reason);
        Assert.Equal(Enumerable.Range(4, batch.Length - 4), report.Invalid.Select(item => item.Index));
        Assert.All(report.Invalid, item => Assert.False(string.IsNullOrWhiteSpace(item.Reason)));
        var retry = await Import(client, new[] { valid with { SourceUrl = "https://example.org/new-id" } });
        Assert.Empty(retry.Created);
        Assert.Single(retry.Skipped);

        using var tooMany = await client.SendAsync(ApiJson.Post("/v1/admin/imports", Enumerable.Repeat(valid, 101).ToArray(), "importer"));
        Assert.Equal(HttpStatusCode.BadRequest, tooMany.StatusCode);
    }

    [Fact]
    public async Task Publication_controls_public_access_and_counts_without_assigning_a_host()
    {
        await factory.ResetAsync();
        using var host = AdminHost();
        using var client = host.CreateClient();
        var report = await Import(client, new[] { Valid(), Valid("https://example.org/other") with { Title = "Outra atividade" } });
        var published = report.Created[0].Id!.Value;
        var rejected = report.Created[1].Id!.Value;
        Assert.Empty(await Map());
        Assert.Equal(0, await CountedEvents());
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Get($"/v1/events/{published}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Post($"/v1/events/{published}/views",
            new { kind = "preview", viewerKey = Guid.NewGuid() }))).StatusCode);
        using var pending = await client.SendAsync(ApiJson.Get("/v1/admin/imports?state=pending", "importer"));
        Assert.Equal(2, (await pending.Content.Read<ImportedEventReview[]>())!.Length);

        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Post($"/v1/admin/imports/{published}/publish", new { }, "importer"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(ApiJson.Post($"/v1/admin/imports/{rejected}/reject", new { }, "importer"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.SendAsync(ApiJson.Post($"/v1/admin/imports/{rejected}/publish", new { }, "importer"))).StatusCode);
        Assert.Equal(published, Assert.Single(await Map()).Id);
        Assert.Equal(1, await CountedEvents());
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(ApiJson.Get($"/v1/events/{rejected}"))).StatusCode);
        using var response = await client.SendAsync(ApiJson.Get($"/v1/events/{published}", "importer"));
        var item = (await response.Content.Read<EventResponse>())!;
        Assert.True(item.Imported);
        Assert.Null(item.HostUserId);
        Assert.Null(item.HostDisplayName);
        Assert.False(item.IsOwner);
        Assert.Equal("Portal cultural", item.SourceName);
        Assert.Equal(item.SourceUrl, item.ExternalUrl);
        using var interest = await client.SendAsync(new HttpRequestMessage(HttpMethod.Put, $"/v1/events/{published}/interest")
        {
            Headers = { { "X-Test-User", "reader" } },
        });
        Assert.Equal(HttpStatusCode.NoContent, interest.StatusCode);
        using var interested = await client.SendAsync(ApiJson.Get($"/v1/events/{published}", "reader"));
        Assert.True((await interested.Content.Read<EventResponse>())!.IsInterested);
        using var attending = await client.SendAsync(ApiJson.Post($"/v1/events/{published}/attendance", new { }, "reader"));
        Assert.Equal(HttpStatusCode.OK, attending.StatusCode);
        using var participation = await client.SendAsync(ApiJson.Get($"/v1/events/{published}", "reader"));
        var updated = (await participation.Content.Read<EventResponse>())!;
        Assert.Equal(1, updated.AttendingCount);
        Assert.Equal(0, updated.InterestedCount);
        using var cancelled = await client.SendAsync(ApiJson.Delete($"/v1/events/{published}/attendance", "reader"));
        Assert.Equal(HttpStatusCode.OK, cancelled.StatusCode);
        using var rejoin = await client.SendAsync(ApiJson.Post($"/v1/events/{published}/attendance", new { }, "reader"));
        Assert.Equal(HttpStatusCode.OK, rejoin.StatusCode);
        Assert.Equal(1, (await rejoin.Content.Read<Happengo.Api.Attendance.AttendanceResponse>())!.AttendingCount);
        foreach (var kind in new[] { "preview", "page" })
        {
            using var view = await client.SendAsync(ApiJson.Post($"/v1/events/{published}/views",
                new { kind, viewerKey = Guid.NewGuid() }));
            Assert.Equal(HttpStatusCode.NoContent, view.StatusCode);
        }
        using var coverageResponse = await client.SendAsync(ApiJson.Get("/v1/admin/stats", "moderator"));
        var coverage = Assert.Single((await coverageResponse.Content.Read<AdminStatsResponse>())!.ImportedCoverage);
        Assert.Equal(new ImportedEventCoverage("Portal cultural", "Centro cultural", 1, 1, 1, 1, 0), coverage);
        using var filed = await client.SendAsync(ApiJson.Post("/v1/reports",
            new { targetType = "event", targetId = published, reason = "spam_scam" }, "reader"));
        Assert.Equal(HttpStatusCode.Created, filed.StatusCode);
        Assert.Equal(4, await factory.WithDb(db => db.ModerationActions.CountAsync(row =>
            row.Action == "import_event" || row.Action == "publish_import" || row.Action == "reject_import")));
        factory.Clock.Set(Instant.FromDateTimeOffset(item.EndAt));
        Assert.Empty(await Map());

        async Task<EventResponse[]> Map()
        {
            using var map = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}"));
            return (await map.Content.Read<EventMapResponse>())!.Items.ToArray();
        }

        async Task<int> CountedEvents()
        {
            using var stats = await client.SendAsync(ApiJson.Get("/v1/admin/stats", "moderator"));
            return (await stats.Content.Read<AdminStatsResponse>())!.Events.Total;
        }
    }

    [Fact]
    public async Task Publish_all_only_publishes_selected_pending_unexpired_imports_and_audits_each_once()
    {
        await factory.ResetAsync();
        using var host = AdminHost();
        using var client = host.CreateClient();
        var original = Valid();
        var imported = await Import(client, new[]
        {
            original,
            Valid("https://example.org/rejected") with { Title = "Rejected import" },
            Valid("https://example.org/unselected") with { Title = "Unselected import" },
            Valid("https://example.org/ended") with { Title = "Ended import", EndAt = original.StartAt!.Value.AddMinutes(1) },
        });
        var ids = imported.Created.Select(row => row.Id!.Value).ToArray();
        using var rejected = await client.SendAsync(ApiJson.Post($"/v1/admin/imports/{ids[1]}/reject", new { }, "importer"));
        Assert.Equal(HttpStatusCode.NoContent, rejected.StatusCode);
        factory.Clock.Set(Instant.FromDateTimeOffset(original.StartAt!.Value.AddMinutes(2)));
        var request = new PublishEventImportsRequest([ids[0], ids[1], ids[3], Guid.NewGuid(), ids[0]]);
        using var denied = await client.SendAsync(ApiJson.Post("/v1/admin/imports/publish-all", request, "moderator"));
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        using var published = await client.SendAsync(ApiJson.Post("/v1/admin/imports/publish-all", request, "importer"));
        Assert.Equal(HttpStatusCode.OK, published.StatusCode);
        Assert.Equal(new PublishEventImportsResult(1, 3), await published.Content.Read<PublishEventImportsResult>());
        using var retry = await client.SendAsync(ApiJson.Post("/v1/admin/imports/publish-all", request, "importer"));
        Assert.Equal(new PublishEventImportsResult(0, 4), await retry.Content.Read<PublishEventImportsResult>());
        using var pending = await client.SendAsync(ApiJson.Get("/v1/admin/imports?state=pending", "importer"));
        Assert.Equal(new[] { ids[2], ids[3] }.Order(), (await pending.Content.Read<ImportedEventReview[]>())!.Select(row => row.Id).Order());
        Assert.Equal(1, await factory.WithDb(db => db.ModerationActions.CountAsync(row => row.Action == "publish_import")));
    }

    [Fact]
    public async Task Reset_pending_allows_reupload_and_preserves_reviewed_and_unselected_imports()
    {
        await factory.ResetAsync();
        using var host = AdminHost();
        using var client = host.CreateClient();
        var batch = new[]
        {
            Valid(),
            Valid("https://example.org/published") with { Title = "Published import" },
            Valid("https://example.org/rejected") with { Title = "Rejected import" },
            Valid("https://example.org/unselected") with { Title = "Unselected import" },
        };
        var report = await Import(client, batch);
        var ids = report.Created.Select(item => item.Id!.Value).ToArray();
        using var published = await client.SendAsync(ApiJson.Post($"/v1/admin/imports/{ids[1]}/publish", new { }, "importer"));
        using var rejected = await client.SendAsync(ApiJson.Post($"/v1/admin/imports/{ids[2]}/reject", new { }, "importer"));
        Assert.Equal(HttpStatusCode.NoContent, published.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, rejected.StatusCode);

        const string route = "/v1/admin/imports/reset-pending";
        var request = new ResetEventImportsRequest([ids[0], ids[1], ids[2], ids[0]]);
        using var denied = await client.SendAsync(ApiJson.Post(route, request, "moderator"));
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        using var reset = await client.SendAsync(ApiJson.Post(route, request, "importer"));
        Assert.Equal(HttpStatusCode.OK, reset.StatusCode);
        Assert.Equal(new ResetEventImportsResult(1, 2), await reset.Content.Read<ResetEventImportsResult>());
        using var retry = await client.SendAsync(ApiJson.Post(route, request, "importer"));
        Assert.Equal(new ResetEventImportsResult(0, 3), await retry.Content.Read<ResetEventImportsResult>());

        var reuploaded = await Import(client, batch);
        Assert.Equal(0, Assert.Single(reuploaded.Created).Index);
        Assert.Equal(3, reuploaded.Skipped.Count);
        using var pending = await client.SendAsync(ApiJson.Get("/v1/admin/imports?state=pending", "importer"));
        Assert.Equal(new[] { ids[3], reuploaded.Created[0].Id!.Value }.Order(),
            (await pending.Content.Read<ImportedEventReview[]>())!.Select(row => row.Id).Order());
        Assert.Equal(1, await factory.WithDb(db => db.ModerationActions.CountAsync(row =>
            row.TargetId == ids[0] && row.Reason == "Reset pending import for re-upload")));
    }

    [Fact]
    public async Task Imported_languages_are_optional_and_filter_discover_after_publication()
    {
        await factory.ResetAsync();
        using var host = AdminHost();
        using var client = host.CreateClient();
        var report = await Import(client, new[]
        {
            Valid() with { Languages = ["ru", "ET", "ru"] },
            Valid("https://example.org/unspecified") with { Title = "Unspecified" },
            Valid("https://example.org/invalid") with { Title = "Invalid", Languages = ["fr"] },
        });
        Assert.Equal(2, report.Created.Count);
        Assert.Single(report.Invalid);
        var ids = report.Created.Select(item => item.Id!.Value).ToArray();
        using var publish = await client.SendAsync(ApiJson.Post("/v1/admin/imports/publish-all", new { ids }, "importer"));
        Assert.Equal(HttpStatusCode.OK, publish.StatusCode);

        using var matching = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}&languages=en&languages=et"));
        var result = Assert.Single((await matching.Content.Read<EventMapResponse>())!.Items);
        Assert.Equal(ids[0], result.Id);
        Assert.Equal(["ru", "et"], result.Languages);
        using var unfiltered = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}"));
        Assert.Equal(2, (await unfiltered.Content.Read<EventMapResponse>())!.Items.Count);
        using var invalid = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}&languages=fr"));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
    }

    [Fact]
    public async Task Moderator_can_edit_published_import_without_changing_attribution_or_host_settings()
    {
        await factory.ResetAsync();
        using var host = AdminHost();
        using var client = host.CreateClient();
        var original = Valid();
        var report = await Import(client, new[] { original });
        var id = Assert.Single(report.Created).Id!.Value;
        var patch = new
        {
            title = "Concerto atualizado",
            original.Description,
            original.StartAt,
            original.EndAt,
            original.TimeZoneId,
            original.Address,
            original.Longitude,
            original.Latitude,
            original.Tags,
            externalUrl = "https://example.org/replacement",
            photosEnabled = true,
            commentsEnabled = true,
        };
        var route = $"/v1/events/{id}";
        using var pending = await client.SendAsync(ApiJson.Patch(route, patch, "moderator"));
        Assert.Equal(HttpStatusCode.NotFound, pending.StatusCode);
        using var published = await client.SendAsync(ApiJson.Post($"/v1/admin/imports/{id}/publish", new { }, "importer"));
        Assert.Equal(HttpStatusCode.NoContent, published.StatusCode);
        using var reader = await client.SendAsync(ApiJson.Patch(route, patch, "reader"));
        Assert.Equal(HttpStatusCode.NotFound, reader.StatusCode);
        using var importer = await client.SendAsync(ApiJson.Patch(route, patch, "importer"));
        Assert.Equal(HttpStatusCode.NotFound, importer.StatusCode);

        factory.Clock.Set(Instant.FromDateTimeOffset(original.StartAt!.Value) + Duration.FromMinutes(5));
        using var edited = await client.SendAsync(ApiJson.Patch(route, patch, "moderator"));
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        var item = (await edited.Content.Read<EventResponse>())!;
        Assert.Equal(patch.title, item.Title);
        Assert.Equal(original.SourceUrl, item.SourceUrl);
        Assert.Equal(original.SourceUrl, item.ExternalUrl);
        Assert.Null(item.HostUserId);
        Assert.False(item.PhotosEnabled);
        Assert.False(item.CommentsEnabled);
    }

    [Fact]
    public async Task Database_defaults_preserve_regular_events()
    {
        await factory.ResetAsync();
        using var host = AdminHost();
        using var client = host.CreateClient();
        var valid = Valid();
        using var response = await client.SendAsync(ApiJson.Post("/v1/events", new
        {
            valid.Title,
            valid.StartAt,
            valid.EndAt,
            valid.TimeZoneId,
            valid.Address,
            valid.Longitude,
            valid.Latitude,
            valid.Tags,
            visibility = "public",
            approvalMode = "open",
        }, "owner"));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var id = (await response.Content.Read<EventResponse>())!.Id;
        await factory.WithDb(async db =>
        {
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE events SET imported = DEFAULT, publish_state = DEFAULT WHERE id = {id}");
            var stored = await db.Events.SingleAsync(item => item.Id == id);
            Assert.False(stored.Imported);
            Assert.Equal("published", stored.PublishState);
            Assert.NotNull(stored.OwnerId);
        });
    }

    [Fact]
    public async Task Reimport_fills_only_the_missing_cover_of_an_exact_published_listing()
    {
        await factory.ResetAsync();
        const string listing = "https://fienta.com/concert";
        const string coverUrl = "https://fienta.com/cf/img/?file=/org/825/cover.jpg";
        using var root = AdminHost();
        using var host = root.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddHttpClient(FientaCover.ClientName)
                .ConfigurePrimaryHttpMessageHandler(() => new CoverResponseHandler())));
        using var client = host.CreateClient();
        var original = Valid(listing);
        var created = Assert.Single((await Import(client, new[] { original })).Created);
        var id = created.Id!.Value;
        using var published = await client.SendAsync(ApiJson.Post($"/v1/admin/imports/{id}/publish", new { }, "importer"));
        Assert.Equal(HttpStatusCode.NoContent, published.StatusCode);

        var mismatch = await Import(client, new[] { original with { SourceUrl = listing + "-other", CoverPhotoUrl = coverUrl } });
        Assert.Empty(mismatch.Updated);
        Assert.Single(mismatch.Skipped);

        // A cover-only reimport can also address listings that are already over.
        factory.Clock.Set(Instant.FromDateTimeOffset(original.EndAt!.Value) + Duration.FromMinutes(1));
        var update = new { sourceUrl = listing, coverPhotoUrl = coverUrl, title = "Changed title" };
        var report = await Import(client, new[] { update, update });
        Assert.Empty(report.Created);
        Assert.Equal(id, Assert.Single(report.Updated).Id);
        Assert.Single(report.Skipped);
        var retry = await Import(client, new[] { update });
        Assert.Empty(retry.Updated);
        Assert.Single(retry.Skipped);
        await factory.WithDb(async db =>
        {
            var stored = await db.Events.SingleAsync(item => item.Id == id);
            Assert.Equal(original.Title, stored.Title);
            Assert.Equal(original.Description, stored.Description);
            Assert.StartsWith($"imported-covers/{id:D}/", stored.CoverBlobName);
        });
    }

    private sealed class CoverResponseHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Assert.Equal("fienta.com", request.RequestUri!.Host);
            using var bitmap = new SKBitmap(8, 8);
            bitmap.Erase(SKColors.Coral);
            using var data = bitmap.Encode(SKEncodedImageFormat.Jpeg, 90);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(data.ToArray()) });
        }
    }

    private Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<Program> AdminHost() =>
        factory.WithWebHostBuilder(builder => builder.UseSetting("Admin:ImportUserIds:0", "importer")
            .UseSetting("Moderation:ModeratorUserIds:0", "moderator"));

    private static async Task<EventImportReport> Import(HttpClient client, object batch)
    {
        using var response = await client.SendAsync(ApiJson.Post("/v1/admin/imports", batch, "importer"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.Read<EventImportReport>())!;
    }

    private static ImportEventRequest Valid(string source = "https://example.org/concert") => new(
        "Concerto ao vivo", "Programação cultural.", (TestData.Now + Duration.FromHours(1)).ToDateTimeOffset(),
        (TestData.Now + Duration.FromHours(2)).ToDateTimeOffset(), "America/Sao_Paulo", "Centro cultural",
        TestData.InsideLng, TestData.InsideLat, [EventTag.Music], "Portal cultural", source, "CC BY 4.0", "Centro cultural");
}
