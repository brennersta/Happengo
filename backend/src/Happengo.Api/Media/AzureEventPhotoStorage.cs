using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Azure.Storage.Sas;

namespace Happengo.Api.Media;

internal sealed class AzureEventPhotoStorage(BlobServiceClient service, string containerName) : IEventPhotoStorage, IDisposable
{
    private readonly BlobContainerClient container = service.GetBlobContainerClient(containerName);
    private readonly SemaphoreSlim keyLock = new(1, 1);
    private UserDelegationKey? key;

    public Task<Uri> CreateUploadUrlAsync(string name, DateTimeOffset expiresAt, CancellationToken cancellationToken) =>
        SignAsync(name, expiresAt, BlobSasPermissions.Create, cancellationToken);

    public Task<Uri> CreateReadUrlAsync(string name, DateTimeOffset expiresAt, CancellationToken cancellationToken) =>
        SignAsync(name, expiresAt, BlobSasPermissions.Read, cancellationToken);

    public async Task<EventPhotoProperties?> GetPropertiesAsync(string name, CancellationToken cancellationToken)
    {
        try
        {
            var properties = (await container.GetBlobClient(name).GetPropertiesAsync(cancellationToken: cancellationToken)).Value;
            return new EventPhotoProperties(properties.ContentLength, properties.ContentType);
        }
        catch (RequestFailedException exception) when (exception.Status == 404)
        {
            return null;
        }
    }

    public async Task DeleteAsync(string name, CancellationToken cancellationToken)
    {
        await container.GetBlobClient(name).DeleteIfExistsAsync(cancellationToken: cancellationToken);
    }

    private async Task<Uri> SignAsync(string name, DateTimeOffset expiresAt, BlobSasPermissions permissions, CancellationToken cancellationToken)
    {
        UserDelegationKey signingKey;
        await keyLock.WaitAsync(cancellationToken);
        try
        {
            var now = DateTimeOffset.UtcNow;
            if (key is null || key.SignedExpiresOn < expiresAt.AddMinutes(5))
            {
                key = (await service.GetUserDelegationKeyAsync(now.AddMinutes(-5), now.AddHours(6), cancellationToken)).Value;
            }

            signingKey = key;
        }
        finally
        {
            keyLock.Release();
        }

        var sas = new BlobSasBuilder
        {
            BlobContainerName = container.Name,
            BlobName = name,
            Resource = "b",
            Protocol = SasProtocol.Https,
            ExpiresOn = expiresAt,
        };
        sas.SetPermissions(permissions);
        var uri = new BlobUriBuilder(container.GetBlobClient(name).Uri)
        {
            Sas = sas.ToSasQueryParameters(signingKey, service.AccountName),
        };
        return uri.ToUri();
    }

    public void Dispose() => keyLock.Dispose();
}
