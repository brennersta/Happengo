using Happengo.Api.Events;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using NodaTime;

namespace Happengo.Api.Media;

public sealed record CoverUploadRequest(string ContentType);
public sealed record CoverConfirmRequest(string BlobName);
public sealed record CoverUploadResponse(Uri UploadUrl, string BlobName, DateTimeOffset ExpiresAt, IReadOnlyDictionary<string, string> Headers);

internal static class MediaModule
{
    private const int MaxBytes = 5 * 1024 * 1024;

    public static void Map(RouteGroupBuilder group)
    {
        var covers = group.MapGroup("/events/{eventId:guid}/cover").WithTags("Media");
        Describe(covers.MapPost("/upload-url", Upload).WithName("RequestEventCoverUpload")).Produces<CoverUploadResponse>();
        Describe(covers.MapPost("/confirm", Confirm).WithName("ConfirmEventCoverUpload")).Produces<EventResponse>();
        Describe(covers.MapDelete("", Remove).WithName("RemoveEventCover")).Produces<EventResponse>();
    }

    private static RouteHandlerBuilder Describe(RouteHandlerBuilder route) => route.AllowAnonymous()
        .ProducesProblem(400).ProducesProblem(401).ProducesProblem(404).ProducesProblem(409);

    private static async Task<IResult> Upload(
        Guid eventId, CoverUploadRequest request, ViewerContext viewer, HappengoDbContext db,
        IClock clock, IEventPhotoStorage storage, CancellationToken cancellationToken)
    {
        var (_, error) = await CheckAsync(db, eventId, viewer, clock, cancellationToken);
        if (error is not null) return error;
        var extension = Extension(request.ContentType);
        if (extension is null) return Problems.InvalidEvent("Choose a JPEG, PNG, or WebP cover.");

        var name = $"{eventId:D}/{Guid.NewGuid():N}.{extension}";
        var expiresAt = DateTimeOffset.UtcNow.AddMinutes(10);
        var url = await storage.CreateUploadUrlAsync(name, expiresAt, cancellationToken);
        return TypedResults.Ok(new CoverUploadResponse(url, name, expiresAt, new Dictionary<string, string>
        {
            ["x-ms-blob-type"] = "BlockBlob",
            ["Content-Type"] = request.ContentType,
        }));
    }

    private static async Task<IResult> Confirm(
        Guid eventId, CoverConfirmRequest request, ViewerContext viewer, HappengoDbContext db,
        IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
    {
        var (state, error) = await CheckAsync(db, eventId, viewer, clock, cancellationToken);
        if (error is not null) return error;
        var name = request.BlobName;
        var prefix = $"{eventId:D}/";
        if (string.IsNullOrEmpty(name) || !name.StartsWith(prefix, StringComparison.Ordinal))
            return Problems.InvalidEvent("The upload does not belong to this event.");

        var file = name[prefix.Length..];
        if (file.Length < 36 || file[32] != '.' || !Guid.TryParseExact(file[..32], "N", out _)
            || file[33..] is not ("jpg" or "png" or "webp"))
            return Problems.InvalidEvent("The upload name is invalid.");

        var properties = await storage.GetPropertiesAsync(name, cancellationToken);
        if (properties is null) return Problems.InvalidEvent("The uploaded cover was not found.");
        if (properties.Length is <= 0 or > MaxBytes || Extension(properties.ContentType) != file[33..])
        {
            await DeleteBestEffortAsync(storage, name, loggerFactory);
            return Problems.InvalidEvent("The cover must be a JPEG, PNG, or WebP image up to 5 MB.");
        }

        return await SaveAsync(db, eventId, viewer, state!, name, clock, storage, loggerFactory, cancellationToken);
    }

    private static async Task<IResult> Remove(
        Guid eventId, ViewerContext viewer, HappengoDbContext db, IClock clock,
        IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
    {
        var (state, error) = await CheckAsync(db, eventId, viewer, clock, cancellationToken);
        if (error is not null) return error;
        return await SaveAsync(db, eventId, viewer, state!, null, clock, storage, loggerFactory, cancellationToken);
    }

    private static async Task<IResult> SaveAsync(
        HappengoDbContext db, Guid id, ViewerContext viewer, EventCoverState state, string? name,
        IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
    {
        var response = await EventCoverAccess.SetAsync(db, id, viewer.Viewer.UserId!.Value,
            state.BlobName, name, clock.GetCurrentInstant(), storage, loggerFactory, cancellationToken);
        if (response is null) return Problems.EventConflict("The event changed while saving the cover.");
        if (state.BlobName is { } previous && previous != name)
            await DeleteBestEffortAsync(storage, previous, loggerFactory);
        return TypedResults.Ok(response);
    }

    private static async Task<(EventCoverState?, ProblemHttpResult?)> CheckAsync(
        HappengoDbContext db, Guid id, ViewerContext viewer, IClock clock, CancellationToken cancellationToken)
    {
        if (viewer.Viewer.UserId is not Guid owner) return (null, Problems.Unauthorized("Sign in to manage event covers."));
        var state = await EventCoverAccess.FindAsync(db, id, owner, cancellationToken);
        if (state is null) return (null, Problems.NotFoundEvent());
        if (state.Cancelled || state.EndAt <= clock.GetCurrentInstant())
            return (null, Problems.EventConflict("A cancelled or ended event cannot change its cover."));
        return (state, null);
    }

    private static string? Extension(string? type) => type switch
    {
        "image/jpeg" => "jpg",
        "image/png" => "png",
        "image/webp" => "webp",
        _ => null,
    };

    private static async Task DeleteBestEffortAsync(IEventPhotoStorage storage, string name, ILoggerFactory loggerFactory)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        try
        {
            await storage.DeleteAsync(name, timeout.Token);
        }
        catch (Exception exception)
        {
            loggerFactory.CreateLogger(nameof(MediaModule)).LogWarning(exception, "Could not delete cover blob {BlobName}.", name);
        }
    }
}
