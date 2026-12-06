using Happengo.Api.Attendance;
using Happengo.Api.Events;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Moderation;
using Happengo.Api.Reports;
using Happengo.Api.Identity;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Media;

internal static class MediaModule
{
    private static readonly SemaphoreSlim ImageJobs = new(2, 2);
    internal const string JpegCache = "public, max-age=31536000, immutable";

    public static void Map(RouteGroupBuilder group)
    {
        group.MapPost("/events/{eventId:guid}/photos", Upload)
            .AllowAnonymous().DisableAntiforgery().RequireRateLimiting(RateLimitPolicies.Uploads)
            .WithName("UploadEventPhoto").WithTags("Media")
            .Produces<EventResponse>(201)
            .ProducesProblem(400).ProducesProblem(401).ProducesProblem(403).ProducesProblem(404).ProducesProblem(409).ProducesProblem(503);
        group.MapDelete("/events/{eventId:guid}/photos/{photoId:guid}", Remove)
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicies.Uploads)
            .WithName("DeleteEventPhoto").WithTags("Media").Produces<EventResponse>()
            .Produces(204).ProducesProblem(401).ProducesProblem(404);
        group.MapPut("/events/{eventId:guid}/photos/{photoId:guid}/cover", SetCover)
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName("SetEventCover").WithTags("Media").Produces<EventResponse>()
            .ProducesProblem(401).ProducesProblem(404);
        group.MapPost("/moderation/events/{eventId:guid}/photos/{photoId:guid}/remove", RemoveByModerator)
            .RequireRateLimiting(RateLimitPolicies.Writes).WithName("ModerateRemoveEventPhoto").WithTags("Moderation")
            .Produces<ModerationActionResponse>().ProducesProblem(400).ProducesProblem(401).ProducesProblem(404);
    }

    private static async Task<IResult> Upload(Guid eventId, string? shareToken, bool? asCover, HttpContext http, ViewerContext viewer,
        HappengoDbContext db, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("Sign in to upload a photo.");
        var now = clock.GetCurrentInstant();
        var context = await EventAccess.FindReadableAsync(db, eventId, viewer.Viewer, now, shareToken, ct);
        if (context is null) return Problems.NotFoundEvent();
        var initial = await CheckAsync(context, now);
        if (initial is not null) return initial;
        if (await db.EventPhotos.CountAsync(row => row.EventId == eventId, ct) >= EventPhotoAccess.Limit)
            return PhotoProblem(409, "photo-limit", "The event gallery is full");

        var (image, error) = await ReadImageAsync(http, PhotoEncoder.Encode, ct);
        if (error is not null || image is null) return error ?? InvalidPhoto();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await EventAccess.LockForUpdateAsync(db, eventId, ct);
        now = clock.GetCurrentInstant();
        context = await EventAccess.FindReadableAsync(db, eventId, viewer.Viewer, now, shareToken, ct);
        if (context is null) return Problems.NotFoundEvent();
        var state = await CheckAsync(context, now);
        if (state is not null) return state;
        var count = await db.EventPhotos.CountAsync(row => row.EventId == eventId, ct);
        if (count >= EventPhotoAccess.Limit) return PhotoProblem(409, "photo-limit", "The event gallery is full");

        var id = Guid.CreateVersion7();
        var name = $"{eventId:D}/{id:N}.jpg";
        var thumbnail = $"{eventId:D}/{id:N}_t.jpg";
        try
        {
            using var fullStream = new MemoryStream(image.Full, writable: false);
            using var thumbnailStream = new MemoryStream(image.Thumbnail, writable: false);
            await storage.UploadAsync(name, fullStream, "image/jpeg", JpegCache, ct);
            await storage.UploadAsync(thumbnail, thumbnailStream, "image/jpeg", JpegCache, ct);
            db.EventPhotos.Add(new EventPhoto
            {
                Id = id,
                EventId = eventId,
                Position = (short)count,
                BlobName = name,
                ThumbBlobName = thumbnail,
                Width = image.Width,
                Height = image.Height,
                Bytes = image.Full.Length,
                UploadedBy = userId,
                CreatedAt = now,
            });
            if (asCover == true)
            {
                var item = await db.Events.SingleAsync(row => row.Id == eventId, ct);
                item.CoverBlobName = name;
            }
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch
        {
            await DeleteBlobsAsync(storage, name, thumbnail, loggerFactory);
            throw;
        }

        var response = await EventAccess.PhotoMutationResponseAsync(db, eventId, userId, now, storage, loggerFactory, ct);
        return TypedResults.Created($"/v1/events/{eventId}/photos/{id}", response);

        async Task<IResult?> CheckAsync(ReadableEventContext row, Instant at)
        {
            if (asCover == true && row.OwnerId != userId)
                return PhotoProblem(403, "not-participant", "Only the organizer can choose the cover photo");
            if (row.OwnerId != userId && !await AttendanceAccess.IsAttendingAsync(db, eventId, userId, ct))
                return PhotoProblem(403, "not-participant", "Only participants can add photos");
            if (!row.PhotosEnabled) return Problems.ContentDisabled("photos");
            if (row.CancelledAt is not null) return PhotoProblem(409, "event-cancelled", "The event is cancelled");
            if (at > row.EndAt + Duration.FromHours(EventPhotoAccess.PhotoUploadGraceHours))
                return PhotoProblem(409, "upload-window-closed", "The photo upload window has closed");
            return null;
        }
    }

    private static async Task<IResult> SetCover(Guid eventId, Guid photoId, ViewerContext viewer,
        HappengoDbContext db, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("Sign in to choose a cover photo.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await EventAccess.LockForUpdateAsync(db, eventId, ct);
        var now = clock.GetCurrentInstant();
        var item = await db.Events.SingleOrDefaultAsync(row => row.Id == eventId && row.OwnerId == userId &&
            row.CancelledAt == null && row.PhotosEnabled, ct);
        if (item is null || await UserDirectory.IsSuspendedForWritesAsync(db, userId, now, ct)) return Problems.NotFoundPhoto();
        var photo = await db.EventPhotos.SingleOrDefaultAsync(row => row.Id == photoId && row.EventId == eventId &&
            row.UploadedBy == userId && row.HiddenAt == null, ct);
        if (photo is null) return Problems.NotFoundPhoto();

        item.CoverBlobName = photo.BlobName;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return TypedResults.Ok(await EventAccess.PhotoMutationResponseAsync(db, eventId, userId, now, storage, loggerFactory, ct));
    }

    private static async Task<IResult> Remove(Guid eventId, Guid photoId, string? shareToken, ViewerContext viewer,
        HappengoDbContext db, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("Sign in to delete a photo.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await ReportAccess.LockTargetAsync(db, ReportTargetType.Photo, photoId, ct);
        await EventAccess.LockForUpdateAsync(db, eventId, ct);
        var owner = await EventAccess.FindOwnerAsync(db, eventId, ct);
        var photo = await db.EventPhotos.SingleOrDefaultAsync(row => row.EventId == eventId && row.Id == photoId, ct);
        if (photo is null || (photo.UploadedBy != userId && owner != userId)) return Problems.NotFoundPhoto();

        var now = clock.GetCurrentInstant();
        if (await ReportAccess.ResolveAsync(db, ReportTargetType.Photo, photoId, userId, "actioned", now, ct) > 0)
        {
            var blobName = string.Concat(photo.BlobName.EnumerateRunes().Take(440).Select(rune => rune.ToString()));
            ModerationAudit.Record(db, userId, "photo", photoId, "delete_reported_photo",
                $"Uploader {photo.UploadedBy:D}: {blobName}", now);
        }
        await RemoveRowAsync(db, photo, ct);
        await tx.CommitAsync(ct);
        await DeleteBlobsAsync(storage, photo.BlobName, photo.ThumbBlobName, loggerFactory);

        var readable = await EventAccess.FindReadableAsync(db, eventId, viewer.Viewer, now, shareToken, ct);
        if (readable is null) return TypedResults.NoContent();
        return TypedResults.Ok(await EventAccess.PhotoMutationResponseAsync(db, eventId, userId, now, storage, loggerFactory, ct));
    }

    private static async Task<IResult> RemoveByModerator(Guid eventId, Guid photoId, ModerationActionRequest request,
        ViewerContext viewer, HappengoDbContext db, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("A signed-in moderator is required.");
        if (!await UserDirectory.IsModeratorAsync(db, userId, ct)) return Problems.NotFoundModeration();
        var reason = request.Reason?.Trim();
        if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500) return Problems.InvalidModerationAction("A reason of 1 to 500 characters is required.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await ReportAccess.LockTargetAsync(db, ReportTargetType.Photo, photoId, ct);
        await EventAccess.LockForUpdateAsync(db, eventId, ct);
        var photo = await db.EventPhotos.SingleOrDefaultAsync(row => row.EventId == eventId && row.Id == photoId, ct);
        if (photo is null) return Problems.NotFoundReportTarget();
        var now = clock.GetCurrentInstant();
        await ReportAccess.ResolveAsync(db, ReportTargetType.Photo, photoId, userId, "actioned", now, ct);
        ModerationAudit.Record(db, userId, "photo", photoId, "remove_photo", reason, now);
        await RemoveRowAsync(db, photo, ct);
        await tx.CommitAsync(ct);
        await DeleteBlobsAsync(storage, photo.BlobName, photo.ThumbBlobName, loggerFactory);
        return TypedResults.Ok(new ModerationActionResponse(ReportTargetType.Photo, photoId, "remove_photo", reason, now.ToDateTimeOffset()));
    }

    private static async Task RemoveRowAsync(HappengoDbContext db, EventPhoto photo, CancellationToken ct)
    {
        db.EventPhotos.Remove(photo);
        await db.SaveChangesAsync(ct);
        var remaining = await db.EventPhotos.Where(row => row.EventId == photo.EventId && row.Position > photo.Position)
            .OrderBy(row => row.Position).Select(row => new { row.Id, row.Position }).ToListAsync(ct);
        foreach (var row in remaining)
        {
            await db.EventPhotos.Where(item => item.Id == row.Id)
                .ExecuteUpdateAsync(update => update.SetProperty(item => item.Position, (short)(row.Position - 1)), ct);
        }
    }

    internal static async Task<(EncodedPhoto? Image, IResult? Error)> ReadImageAsync(
        HttpContext http, Func<byte[], EncodedPhoto?> encode, CancellationToken ct)
    {
        if (http.Request.ContentLength > PhotoEncoder.MaxBytes || !http.Request.HasFormContentType)
            return (null, InvalidPhoto());
        if (!await ImageJobs.WaitAsync(TimeSpan.FromSeconds(10), ct))
        {
            http.Response.Headers.RetryAfter = "5";
            return (null, PhotoProblem(503, "image-busy", "Photo processing is busy"));
        }

        EncodedPhoto? image;
        try
        {
            var limit = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
            if (limit is { IsReadOnly: false }) limit.MaxRequestBodySize = PhotoEncoder.MaxBytes;
            http.Features.Set<IFormFeature>(new FormFeature(http.Request, new FormOptions { MultipartBodyLengthLimit = PhotoEncoder.MaxBytes }));
            var form = await http.Request.ReadFormAsync(ct);
            var file = form.Files.GetFile("file");
            if (form.Files.Count != 1 || file is null || file.Length is <= 0 or > PhotoEncoder.MaxBytes)
                return (null, InvalidPhoto());
            using var bytes = new MemoryStream((int)file.Length);
            await file.CopyToAsync(bytes, ct);
            image = encode(bytes.ToArray());
        }
        catch (Exception exception) when (exception is BadHttpRequestException or InvalidDataException)
        {
            return (null, InvalidPhoto());
        }
        finally
        {
            ImageJobs.Release();
        }
        return image is null ? (null, InvalidPhoto()) : (image, null);
    }

    internal static async Task DeleteBlobsAsync(IEventPhotoStorage storage, string? name, string? thumbnail, ILoggerFactory loggerFactory)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        foreach (var key in new[] { name, thumbnail }.OfType<string>())
        {
            try { await storage.DeleteAsync(key, timeout.Token); }
            catch (Exception error) { loggerFactory.CreateLogger("Happengo.Api.Media").LogWarning(error, "Could not delete photo blob {BlobName}.", key); }
        }
    }

    private static IResult InvalidPhoto() => PhotoProblem(400, "invalid-photo", "Choose a valid JPEG, PNG, or WebP up to 5 MB");

    private static IResult PhotoProblem(int status, string type, string title) => TypedResults.Problem(statusCode: status,
        title: title, type: $"https://happengo.app/problems/{type}", extensions: new Dictionary<string, object?> { ["code"] = type.Replace('-', '_') });
}
