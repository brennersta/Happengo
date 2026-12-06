using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Happengo.Api.Admin;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Moderation;
using Happengo.Api.Media;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events.Imports;

public sealed record ImportEventRequest(string? Title, string? Description, DateTimeOffset? StartAt,
    DateTimeOffset? EndAt, string? TimeZoneId, string? Address, double? Longitude, double? Latitude,
    EventTag[]? Tags, string? SourceName, string? SourceUrl, string? SourceLicense, string? OrganiserName, string[]? Languages = null, string? CoverPhotoUrl = null);

public sealed record PublishEventImportsRequest(Guid[]? Ids);
public sealed record PublishEventImportsResult(int Published, int Skipped);
public sealed record ResetEventImportsRequest(Guid[]? Ids);
public sealed record ResetEventImportsResult(int Removed, int Skipped);

public sealed record ImportEventOutcome(int Index, Guid? Id = null, string? Reason = null);

public sealed record EventImportReport(IReadOnlyList<ImportEventOutcome> Created,
    IReadOnlyList<ImportEventOutcome> Skipped, IReadOnlyList<ImportEventOutcome> Invalid,
    IReadOnlyList<ImportEventOutcome> Updated);

public sealed record ImportedEventReview(Guid Id, string Title, string? Description,
    DateTimeOffset StartAt, DateTimeOffset EndAt, string TimeZoneId, string Address,
    double Longitude, double Latitude, IReadOnlyList<EventTag> Tags,
    string SourceName, string SourceUrl, string? SourceLicense, string? OrganiserName, string State, IReadOnlyList<string> Languages, string? CoverPhotoUrl);

internal static class EventImportRoutes
{
    private static readonly JsonSerializerOptions ImportJson = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        NumberHandling = JsonNumberHandling.Strict,
        Converters = { new JsonStringEnumConverter(allowIntegerValues: false) },
    };

    internal static void Map(RouteGroupBuilder v1)
    {
        var group = v1.MapGroup("/admin/imports").RequireAuthorization(ImportAdminAccess.Policy)
            .WithTags("Admin").ProducesProblem(401).ProducesProblem(403);
        group.MapPost("", Import).WithName("ImportEvents").WithMetadata(new AllowsImportService())
            .Accepts<ImportEventRequest[]>("application/json").Produces<EventImportReport>()
            .RequireRateLimiting(RateLimitPolicies.Writes).ProducesProblem(400).Produces(415).ProducesProblem(429);
        group.MapGet("", List).WithName("ListEventImports").Produces<ImportedEventReview[]>()
            .RequireRateLimiting(RateLimitPolicies.AdminReads).ProducesProblem(400).ProducesProblem(429);
        group.MapPost("/publish-all", PublishAll).WithName("PublishAllEventImports")
            .RequireRateLimiting(RateLimitPolicies.Writes).Produces<PublishEventImportsResult>()
            .ProducesProblem(400).ProducesProblem(429);
        group.MapPost("/reset-pending", ResetPending).WithName("ResetPendingEventImports")
            .RequireRateLimiting(RateLimitPolicies.Writes).Produces<ResetEventImportsResult>()
            .ProducesProblem(400).ProducesProblem(429);
        group.MapPost("/{id:guid}/publish", Publish).WithName("PublishEventImport")
            .RequireRateLimiting(RateLimitPolicies.Writes).Produces(204).ProducesProblem(404).ProducesProblem(409);
        group.MapPost("/{id:guid}/reject", Reject).WithName("RejectEventImport")
            .RequireRateLimiting(RateLimitPolicies.Writes).Produces(204).ProducesProblem(404).ProducesProblem(409);
    }

    private static async Task<IResult> Import(HttpRequest request, HappengoDbContext db, ViewerContext viewer,
        IClock clock, IServiceScopeFactory scopes, IHttpClientFactory clients, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        var actor = viewer.Viewer.UserId;
        if (actor is null && !AllowsImportService.IsMachine(request.HttpContext.User))
            return Problems.Unauthorized("A signed-in administrator is required.");
        if (!request.HasJsonContentType()) return TypedResults.StatusCode(StatusCodes.Status415UnsupportedMediaType);
        JsonElement[]? items;
        try
        {
            items = await request.ReadFromJsonAsync<JsonElement[]>(ct);
        }
        catch (JsonException)
        {
            return Problems.InvalidEvent("Provide a valid JSON array of events.");
        }
        if (items is not { Length: >= 1 and <= 100 }) return Problems.InvalidEvent("Provide 1 to 100 events per import.");

        var now = clock.GetCurrentInstant();
        var created = new List<ImportEventOutcome>();
        var skipped = new List<ImportEventOutcome>();
        var invalid = new List<ImportEventOutcome>();
        const string coverOmitted = "Event imported without its cover photo.";
        var covers = new List<(ImportEventOutcome Outcome, Uri Url, int? CreatedIndex, bool Published)>();
        var scheduledCovers = new HashSet<Guid>();
        var added = new List<Event>();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Serialize import batches so both duplicate checks account for previously committed files.
        await db.Database.ExecuteSqlRawAsync(
            "SELECT pg_advisory_xact_lock(hashtextextended('happengo:event-import', 0))", ct);
        for (var index = 0; index < items.Length; index++)
        {
            ImportEventRequest? input;
            try
            {
                input = items[index].Deserialize<ImportEventRequest>(ImportJson);
            }
            catch (JsonException exception)
            {
                invalid.Add(new ImportEventOutcome(index, Reason: $"Invalid or unsupported field: {exception.Path ?? "$"}."));
                continue;
            }

            var coverRequested = !string.IsNullOrWhiteSpace(input?.CoverPhotoUrl);
            Uri? coverUrl = null;
            if (coverRequested && PublicHttpsUrl.TryNormalize(input?.SourceUrl, out var sourceUrl)
                && FientaCover.TryGetUrl(sourceUrl, input!.CoverPhotoUrl, out coverUrl))
            {
                var existing = await db.Events.IgnoreQueryFilters().SingleOrDefaultAsync(item => item.SourceUrl == sourceUrl, ct);
                if (existing is not null)
                {
                    if (existing.Imported && existing.CoverBlobName is null
                        && (existing.PublishState == "pending" || (existing.PublishState == "published" && actor is not null))
                        && scheduledCovers.Add(existing.Id))
                    {
                        covers.Add((new ImportEventOutcome(index, existing.Id, "Existing event cover could not be added."),
                            coverUrl!, null, existing.PublishState == "published"));
                    }
                    else
                    {
                        skipped.Add(new ImportEventOutcome(index, Reason: "Source URL already exists."));
                    }
                    continue;
                }
            }

            if (!TryRead(input, now, out var row, out var reason))
            {
                invalid.Add(new ImportEventOutcome(index, Reason: reason));
                continue;
            }

            var duplicate = await FindDuplicateAsync(db, added, row!, ct);
            if (duplicate is not null)
            {
                skipped.Add(new ImportEventOutcome(index, Reason: duplicate));
                continue;
            }

            db.Events.Add(row!);
            added.Add(row!);
            if (coverUrl is not null) covers.Add((new ImportEventOutcome(index, row!.Id), coverUrl, created.Count, false));
            created.Add(new ImportEventOutcome(index, row!.Id, coverRequested ? coverOmitted : null));
            ModerationAudit.Record(db, actor, "event", row!.Id, "import_event",
                actor is null ? "Imported for review by service" : "Imported for review", now);
        }

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        var results = created.ToArray();
        var savedCovers = new bool[items.Length];
        if (covers.Count > 0)
        {
            var logger = loggerFactory.CreateLogger("Happengo.Api.Events.Imports");
            using var coverBudget = CancellationTokenSource.CreateLinkedTokenSource(ct);
            coverBudget.CancelAfter(TimeSpan.FromSeconds(25));
            using var client = clients.CreateClient(FientaCover.ClientName);
            try
            {
                await Parallel.ForEachAsync(covers, new ParallelOptions
                {
                    MaxDegreeOfParallelism = 4,
                    CancellationToken = coverBudget.Token,
                }, async (cover, token) =>
                {
                    savedCovers[cover.Outcome.Index] = await FientaCover.SaveAsync(
                        cover.Outcome.Id!.Value, cover.Url, cover.Published, client, scopes, logger, token);
                });
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                // Rows already committed without a cover remain available for review.
            }
        }
        var updated = new List<ImportEventOutcome>();
        foreach (var cover in covers)
        {
            if (savedCovers[cover.Outcome.Index])
            {
                if (cover.CreatedIndex is int index)
                    results[index] = results[index] with { Reason = null };
                else
                    updated.Add(cover.Outcome with { Reason = null });
            }
            else if (cover.CreatedIndex is null)
                skipped.Add(cover.Outcome);
        }
        return TypedResults.Ok(new EventImportReport(results, skipped.OrderBy(item => item.Index).ToArray(), invalid, updated));
    }

    private static bool TryRead(ImportEventRequest? request, Instant now, out Event? row, out string reason)
    {
        row = null;
        var sourceName = request?.SourceName?.Trim();
        if (request is null || sourceName is not { Length: > 0 and <= 160 } || sourceName.Any(char.IsControl))
        {
            reason = "SourceName is required and must be at most 160 characters.";
            return false;
        }
        if (!PublicHttpsUrl.TryNormalize(request.SourceUrl, out var sourceUrl))
        {
            reason = "SourceUrl must be a public HTTPS URL.";
            return false;
        }
        var license = request.SourceLicense?.Trim();
        var organiser = request.OrganiserName?.Trim();
        if (license?.Length > 240 || organiser?.Length > 160 || organiser?.Contains('@') == true
            || organiser?.Count(char.IsDigit) >= 7)
        {
            reason = "Use a license of up to 240 characters and a public organiser name of up to 160 characters without contact details.";
            return false;
        }
        if (new[] { request.Title, request.Description, request.Address, license, organiser }
            .Any(text => text?.Contains('\0') == true))
        {
            reason = "Event text cannot contain a null character.";
            return false;
        }
        if (!CreateEventValidator.TryValidate(new CreateEventRequest
        {
            Title = request.Title,
            Description = request.Description,
            StartAt = request.StartAt,
            EndAt = request.EndAt,
            TimeZoneId = request.TimeZoneId,
            Address = request.Address,
            Longitude = request.Longitude,
            Latitude = request.Latitude,
            Tags = request.Tags,
            Languages = request.Languages,
            Visibility = EventVisibility.Public,
            ApprovalMode = ApprovalMode.Open,
        }, now, out var validated, out reason)) return false;

        if (validated!.StartAt > now + Duration.FromDays(120))
        {
            reason = "StartAt cannot be more than 120 days ahead.";
            return false;
        }

        row = new Event
        {
            Id = Guid.CreateVersion7(),
            Imported = true,
            PublishState = "pending",
            SourceName = sourceName,
            SourceUrl = sourceUrl,
            ExternalUrl = sourceUrl,
            SourceLicense = string.IsNullOrEmpty(license) ? null : license,
            OrganiserName = string.IsNullOrEmpty(organiser) ? null : organiser,
            Title = validated.Title,
            Description = validated.Description,
            StartAt = validated.StartAt,
            EndAt = validated.EndAt,
            TimeZoneId = validated.TimeZoneId,
            Address = validated.Address,
            Location = GeoPoint.FromLngLat(validated.Longitude, validated.Latitude),
            Tags = validated.Tags,
            Languages = validated.Languages,
            Visibility = EventVisibility.Public,
            ApprovalMode = ApprovalMode.Open,
            ShareTokenHash = ShareToken.Hash(ShareToken.New()),
            CreatedAt = now,
            UpdatedAt = now,
            PhotosEnabled = false,
            CommentsEnabled = false,
        };
        return true;
    }

    private static async Task<string?> FindDuplicateAsync(HappengoDbContext db, List<Event> added, Event row, CancellationToken ct)
    {
        var all = db.Events.IgnoreQueryFilters().AsNoTracking();
        if (added.Any(item => item.SourceUrl == row.SourceUrl) || await all.AnyAsync(item => item.SourceUrl == row.SourceUrl, ct))
            return "Source URL already exists.";

        var title = NormalizeTitle(row.Title);
        var nearby = await db.Events.FromSqlInterpolated($"""
            SELECT * FROM events
            WHERE start_at = {row.StartAt}
              AND ST_DWithin(location::geography, ST_SetSRID(ST_MakePoint({row.Location.X}, {row.Location.Y}), 4326)::geography, 100)
            """).IgnoreQueryFilters().AsNoTracking().Select(item => item.Title).ToListAsync(ct);
        if (nearby.Any(candidate => NormalizeTitle(candidate) == title)) return "Same title and start within 100 meters.";

        foreach (var item in added.Where(candidate => candidate.StartAt == row.StartAt && NormalizeTitle(candidate.Title) == title))
        {
            var within = await db.Database.SqlQuery<bool>($"""
                SELECT ST_DWithin(
                    ST_SetSRID(ST_MakePoint({row.Location.X}, {row.Location.Y}), 4326)::geography,
                    ST_SetSRID(ST_MakePoint({item.Location.X}, {item.Location.Y}), 4326)::geography, 100) AS "Value"
                """).SingleAsync(ct);
            if (within) return "Same title and start within 100 meters.";
        }
        return null;
    }

    private static string NormalizeTitle(string title) =>
        string.Join(' ', title.Normalize(NormalizationForm.FormKC).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
            .ToUpperInvariant();

    private static async Task<IResult> List(string? state, HttpContext http, HappengoDbContext db,
        IEventPhotoStorage storage, IClock clock, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        state ??= "pending";
        if (state is not ("pending" or "published" or "rejected")) return Problems.InvalidEvent("Unsupported import state.");
        var imported = await db.Events.IgnoreQueryFilters().AsNoTracking()
            .Where(item => item.Imported && item.PublishState == state)
            .OrderBy(item => item.StartAt).ThenBy(item => item.Id).ToListAsync(ct);
        var now = clock.GetCurrentInstant();
        var logger = loggerFactory.CreateLogger("Happengo.Api.Events.Imports");
        return TypedResults.Ok(await Task.WhenAll(imported.Select(async item => new ImportedEventReview(item.Id, item.Title, item.Description,
            item.StartAt.ToDateTimeOffset(), item.EndAt.ToDateTimeOffset(), item.TimeZoneId, item.Address,
            item.Location.X, item.Location.Y, item.Tags, item.SourceName!, item.SourceUrl!,
            item.SourceLicense, item.OrganiserName, item.PublishState, item.Languages,
            await ImportedCoverStorage.ReadUrlAsync(storage, item.CoverBlobName, now, logger, ct)))));
    }

    private static async Task<IResult> PublishAll(PublishEventImportsRequest request, HappengoDbContext db,
        ViewerContext viewer, IClock clock, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not { } actor) return Problems.Unauthorized("A signed-in administrator is required.");
        if (request.Ids is not { Length: > 0 } ids) return Problems.InvalidEvent("Select pending event imports to publish.");
        var selected = ids.Distinct().ToArray();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT id FROM events WHERE id = ANY({selected}) AND imported ORDER BY id FOR UPDATE", ct);
        var now = clock.GetCurrentInstant();
        var rows = await db.Events.IgnoreQueryFilters()
            .Where(item => selected.Contains(item.Id) && item.Imported && item.PublishState == "pending" && item.EndAt > now)
            .ToListAsync(ct);
        foreach (var row in rows)
        {
            row.PublishState = "published";
            row.UpdatedAt = now;
            ModerationAudit.Record(db, actor, "event", row.Id, "publish_import", "Reviewed imported event", now);
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return TypedResults.Ok(new PublishEventImportsResult(rows.Count, selected.Length - rows.Count));
    }

    private static async Task<IResult> ResetPending(ResetEventImportsRequest request, HappengoDbContext db,
        ViewerContext viewer, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not { } actor) return Problems.Unauthorized("A signed-in administrator is required.");
        if (request.Ids is not { Length: > 0 } ids) return Problems.InvalidEvent("Select pending event imports to reset.");
        var selected = ids.Distinct().ToArray();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT id FROM events WHERE id = ANY({selected}) AND imported ORDER BY id FOR UPDATE", ct);
        var rows = await db.Events.IgnoreQueryFilters()
            .Where(item => selected.Contains(item.Id) && item.Imported && item.PublishState == "pending")
            .ToListAsync(ct);
        var now = clock.GetCurrentInstant();
        foreach (var row in rows)
            ModerationAudit.Record(db, actor, "event", row.Id, "reject_import", "Reset pending import for re-upload", now);
        db.Events.RemoveRange(rows);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        var logger = loggerFactory.CreateLogger("Happengo.Api.Events.Imports");
        await Task.WhenAll(rows.Select(row => row.CoverBlobName).OfType<string>()
            .Select(name => ImportedCoverStorage.DeleteAsync(storage, name, logger)));
        return TypedResults.Ok(new ResetEventImportsResult(rows.Count, selected.Length - rows.Count));
    }

    private static Task<IResult> Publish(Guid id, HappengoDbContext db, ViewerContext viewer, IClock clock,
        IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct) =>
        Review(id, "published", "publish_import", db, viewer, clock, storage, loggerFactory, ct);

    private static Task<IResult> Reject(Guid id, HappengoDbContext db, ViewerContext viewer, IClock clock,
        IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct) =>
        Review(id, "rejected", "reject_import", db, viewer, clock, storage, loggerFactory, ct);

    private static async Task<IResult> Review(Guid id, string state, string action, HappengoDbContext db,
        ViewerContext viewer, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not { } actor) return Problems.Unauthorized("A signed-in administrator is required.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await EventAccess.LockForUpdateAsync(db, id, ct);
        var row = await db.Events.IgnoreQueryFilters().SingleOrDefaultAsync(item => item.Id == id && item.Imported, ct);
        if (row is null) return Problems.NotFoundEvent();
        if (row.PublishState == state) return TypedResults.NoContent();
        if (row.PublishState != "pending") return Problems.EventConflict("Only pending imports can be reviewed.");
        var now = clock.GetCurrentInstant();
        if (state == "published" && row.EndAt <= now) return Problems.EventConflict("An ended import cannot be published.");
        var discardedCover = state == "rejected" ? row.CoverBlobName : null;
        if (discardedCover is not null) row.CoverBlobName = null;
        row.PublishState = state;
        row.UpdatedAt = now;
        ModerationAudit.Record(db, actor, "event", id, action, "Reviewed imported event", now);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        if (discardedCover is not null)
            await ImportedCoverStorage.DeleteAsync(storage, discardedCover, loggerFactory.CreateLogger("Happengo.Api.Events.Imports"));
        return TypedResults.NoContent();
    }
}
