using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Media;
using Microsoft.EntityFrameworkCore;

namespace Happengo.Api.Events.Imports;

internal static class FientaCover
{
    private static readonly HttpClient Client = new(new SocketsHttpHandler
    {
        AllowAutoRedirect = false,
        UseCookies = false,
    });

    internal static bool TryGetUrl(string? sourceUrl, string? coverUrl, out Uri? cover)
    {
        cover = null;
        if (!TryFientaUrl(sourceUrl, out _) || !TryFientaUrl(coverUrl, out var image)
            || image.AbsolutePath != "/cf/img/") return false;
        // Rebuild the image request with only Fienta's organisation image path.
        var query = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(image.Query);
        if (!query.TryGetValue("file", out var file) || file.Count != 1
            || !System.Text.RegularExpressions.Regex.IsMatch(file.ToString(),
                @"\A/org/[0-9]+/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)\z",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase)) return false;
        cover = new Uri("https://fienta.com/cf/img/?width=1070&format=jpeg&gcs=true&file="
            + Uri.EscapeDataString(file.ToString()));
        return true;
    }

    private static bool TryFientaUrl(string? value, out Uri url)
    {
        if (value is { Length: > 0 and <= 2048 } && Uri.TryCreate(value, UriKind.Absolute, out var parsed)
            && parsed.Scheme == Uri.UriSchemeHttps && parsed.IsDefaultPort && parsed.UserInfo.Length == 0
            && parsed.IdnHost == "fienta.com")
        {
            url = parsed;
            return true;
        }
        url = null!;
        return false;
    }

    internal static async Task<bool> SaveAsync(Guid eventId, Uri cover, IServiceScopeFactory scopes, ILogger logger, CancellationToken ct)
    {
        var name = $"imported-covers/{eventId:D}.jpg";
        var uploaded = false;
        var attached = false;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(6));
        var token = timeout.Token;
        await using var scope = scopes.CreateAsyncScope();
        var storage = scope.ServiceProvider.GetRequiredService<IEventPhotoStorage>();
        try
        {
            using var response = await Client.GetAsync(cover, HttpCompletionOption.ResponseHeadersRead, token);
            if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > ImportedCoverStorage.MaxBytes) return false;
            await using var source = await response.Content.ReadAsStreamAsync(token);
            using var bytes = new MemoryStream();
            var buffer = new byte[32 * 1024];
            int read;
            while ((read = await source.ReadAsync(buffer, token)) > 0)
            {
                if (bytes.Length + read > ImportedCoverStorage.MaxBytes) return false;
                bytes.Write(buffer, 0, read);
            }
            uploaded = await ImportedCoverStorage.SaveAsync(storage, name, bytes.ToArray(), token);
            if (!uploaded) return false;
            var db = scope.ServiceProvider.GetRequiredService<HappengoDbContext>();
            attached = await db.Events.IgnoreQueryFilters()
                .Where(row => row.Id == eventId && row.Imported && row.PublishState == "pending" && row.CoverBlobName == null)
                .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.CoverBlobName, name), token) == 1;
            return attached;
        }
        catch (Exception exception) when (exception is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            logger.LogWarning("Could not store imported cover for {EventId}. Error type: {ErrorType}.", eventId, exception.GetType().Name);
            return false;
        }
        finally
        {
            if (uploaded && !attached) await ImportedCoverStorage.DeleteAsync(storage, name, logger);
        }
    }
}
