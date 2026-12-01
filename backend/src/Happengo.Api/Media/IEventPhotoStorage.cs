namespace Happengo.Api.Media;

public sealed record EventPhotoProperties(long Length, string ContentType);

public interface IEventPhotoStorage
{
    Task<Uri> CreateUploadUrlAsync(string name, DateTimeOffset expiresAt, CancellationToken cancellationToken);
    Task<EventPhotoProperties?> GetPropertiesAsync(string name, CancellationToken cancellationToken);
    Task DeleteAsync(string name, CancellationToken cancellationToken);
    Task<Uri> CreateReadUrlAsync(string name, DateTimeOffset expiresAt, CancellationToken cancellationToken);
}
