using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Azure.Storage.Sas;

namespace Happengo.Api.Media;

internal sealed class AzureEventPhotoStorage(BlobServiceClient service, string containerName) : IEventPhotoStorage, IDisposable
{
    private readonly BlobContainerClient container = service.GetBlobContainerClient(containerName);
    private readonly SemaphoreSlim keyLock = new(1, 1);
    private UserDelegationKey? key;

    public async Task UploadAsync(string name, Stream content, string contentType, string cacheControl, CancellationToken cancellationToken)
    {
        await container.GetBlobClient(name).UploadAsync(content, new BlobUploadOptions
        {
            HttpHeaders = new BlobHttpHeaders { ContentType = contentType, CacheControl = cacheControl },
            Conditions = new BlobRequestConditions { IfNoneMatch = Azure.ETag.All },
        }, cancellationToken);
    }

    public async Task DeleteAsync(string name, CancellationToken cancellationToken)
    {
        await container.GetBlobClient(name).DeleteIfExistsAsync(cancellationToken: cancellationToken);
    }

    public async Task<Uri> CreateReadUrlAsync(string name, DateTimeOffset expiresAt, CancellationToken cancellationToken)
    {
        UserDelegationKey signingKey;
        await keyLock.WaitAsync(cancellationToken);
        try
        {
            var now = DateTimeOffset.UtcNow;
            if (key is null || key.SignedExpiresOn < expiresAt.AddMinutes(5))
            {
                key = (await service.GetUserDelegationKeyAsync(expiresAt.AddMinutes(-35), now.AddHours(6), cancellationToken)).Value;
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
            StartsOn = expiresAt.AddMinutes(-35),
            ExpiresOn = expiresAt,
        };
        sas.SetPermissions(BlobSasPermissions.Read);
        var uri = new BlobUriBuilder(container.GetBlobClient(name).Uri)
        {
            Sas = sas.ToSasQueryParameters(signingKey, service.AccountName),
        };
        return uri.ToUri();
    }

    public void Dispose() => keyLock.Dispose();
}
