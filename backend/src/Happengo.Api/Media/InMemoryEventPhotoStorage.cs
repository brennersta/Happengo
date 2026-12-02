using System.Collections.Concurrent;

namespace Happengo.Api.Media;

internal sealed class InMemoryEventPhotoStorage : IEventPhotoStorage
{
    private readonly ConcurrentDictionary<string, EventPhotoProperties> blobs = new(StringComparer.Ordinal);

    private readonly ConcurrentDictionary<string, byte[]> bytes = new(StringComparer.Ordinal);

    internal void Seed(string name, EventPhotoProperties properties) => blobs[name] = properties;
    internal string? FailingReadBlob { get; set; }
    internal void Clear()
    {
        blobs.Clear();
        bytes.Clear();
        FailingReadBlob = null;
    }

    public async Task UploadAsync(string name, Stream content, string contentType, string cacheControl, CancellationToken cancellationToken)
    {
        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, cancellationToken);
        blobs[name] = new EventPhotoProperties(buffer.Length, contentType);
        bytes[name] = buffer.ToArray();
    }

    internal byte[]? ReadBytes(string name) => bytes.GetValueOrDefault(name);

    internal Task<EventPhotoProperties?> GetPropertiesAsync(string name, CancellationToken cancellationToken) =>
        Task.FromResult(blobs.GetValueOrDefault(name));

    public Task DeleteAsync(string name, CancellationToken cancellationToken)
    {
        blobs.TryRemove(name, out _);
        bytes.TryRemove(name, out _);
        return Task.CompletedTask;
    }

    public Task<Uri> CreateReadUrlAsync(string name, DateTimeOffset expiresAt, CancellationToken cancellationToken) =>
        name == FailingReadBlob
            ? Task.FromException<Uri>(new InvalidOperationException("Test read URL failure."))
            : Task.FromResult(new Uri($"https://photos.invalid/read/{name}?expires={expiresAt.ToUnixTimeSeconds()}"));
}
