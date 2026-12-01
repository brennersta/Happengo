using System.Collections.Concurrent;

namespace Happengo.Api.Media;

internal sealed class InMemoryEventPhotoStorage : IEventPhotoStorage
{
    private readonly ConcurrentDictionary<string, EventPhotoProperties> blobs = new(StringComparer.Ordinal);

    internal void Seed(string name, EventPhotoProperties properties) => blobs[name] = properties;
    internal string? FailingReadBlob { get; set; }
    internal void Clear()
    {
        blobs.Clear();
        FailingReadBlob = null;
    }

    public Task<Uri> CreateUploadUrlAsync(string name, DateTimeOffset expiresAt, CancellationToken cancellationToken) =>
        Task.FromResult(new Uri($"https://photos.invalid/upload/{name}"));

    public Task<EventPhotoProperties?> GetPropertiesAsync(string name, CancellationToken cancellationToken) =>
        Task.FromResult(blobs.GetValueOrDefault(name));

    public Task DeleteAsync(string name, CancellationToken cancellationToken)
    {
        blobs.TryRemove(name, out _);
        return Task.CompletedTask;
    }

    public Task<Uri> CreateReadUrlAsync(string name, DateTimeOffset expiresAt, CancellationToken cancellationToken) =>
        name == FailingReadBlob
            ? Task.FromException<Uri>(new InvalidOperationException("Test read URL failure."))
            : Task.FromResult(new Uri($"https://photos.invalid/read/{name}"));
}
