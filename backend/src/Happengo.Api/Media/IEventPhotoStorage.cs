namespace Happengo.Api.Media;

public sealed record EventPhotoProperties(long Length, string ContentType);

public interface IEventPhotoStorage
{
    Task UploadAsync(string name, Stream content, string contentType, string cacheControl, CancellationToken cancellationToken);
    Task DeleteAsync(string name, CancellationToken cancellationToken);
    Task<Uri> CreateReadUrlAsync(string name, DateTimeOffset expiresAt, CancellationToken cancellationToken);
}
