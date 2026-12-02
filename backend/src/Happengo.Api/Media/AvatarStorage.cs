namespace Happengo.Api.Media;

public static class AvatarStorage
{
    public static async Task<(string? Full, string? Thumb, IResult? Error)> UploadAsync(
        HttpContext http, Guid userId, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        var (image, error) = await MediaModule.ReadImageAsync(http, PhotoEncoder.EncodeAvatar, ct);
        if (image is null) return (null, null, error);
        var key = $"avatars/{userId:D}/{Guid.CreateVersion7():N}";
        var full = $"{key}.jpg";
        var thumb = $"{key}_t.jpg";
        try
        {
            using var fullStream = new MemoryStream(image.Full, writable: false);
            using var thumbStream = new MemoryStream(image.Thumbnail, writable: false);
            await storage.UploadAsync(full, fullStream, "image/jpeg", MediaModule.JpegCache, ct);
            await storage.UploadAsync(thumb, thumbStream, "image/jpeg", MediaModule.JpegCache, ct);
            return (full, thumb, null);
        }
        catch
        {
            await DeleteAsync(storage, full, thumb, loggerFactory);
            throw;
        }
    }

    public static Task DeleteAsync(IEventPhotoStorage storage, string? full, string? thumb, ILoggerFactory loggerFactory) =>
        MediaModule.DeleteBlobsAsync(storage, full, thumb, loggerFactory);
}
