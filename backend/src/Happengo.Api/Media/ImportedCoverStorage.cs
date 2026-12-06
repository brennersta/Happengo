using NodaTime;

namespace Happengo.Api.Media;

public static class ImportedCoverStorage
{
    public const int MaxBytes = PhotoEncoder.MaxBytes;

    public static async Task<bool> SaveAsync(IEventPhotoStorage storage, string name, byte[] bytes, CancellationToken ct)
    {
        if (PhotoEncoder.Encode(bytes) is not { } photo) return false;
        using var content = new MemoryStream(photo.Full, writable: false);
        await storage.UploadAsync(name, content, "image/jpeg", "private, max-age=3600", ct);
        return true;
    }

    public static async Task<string?> ReadUrlAsync(IEventPhotoStorage storage, string? name, Instant now, ILogger logger, CancellationToken ct)
    {
        if (name is null) return null;
        try
        {
            return (await storage.CreateReadUrlAsync(name, EventPhotoAccess.SlotExpiry(now), ct)).AbsoluteUri;
        }
        catch (Exception exception) when (exception is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            logger.LogWarning("Could not sign an imported cover. Error type: {ErrorType}.", exception.GetType().Name);
            return null;
        }
    }

    public static async Task DeleteAsync(IEventPhotoStorage storage, string name, ILogger logger)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        try
        {
            await storage.DeleteAsync(name, timeout.Token);
        }
        catch (Exception exception)
        {
            logger.LogWarning("Could not delete an imported cover. Error type: {ErrorType}.", exception.GetType().Name);
        }
    }
}
