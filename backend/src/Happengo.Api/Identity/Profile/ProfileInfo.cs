using System.Text.Json;

namespace Happengo.Api.Identity.Profile;

public sealed record ProfileInfoRequest(string? Bio, string? Category, string? WebsiteUrl, string[]? Links, string? PublicAddress);

public sealed record VerificationBadge(string Type, string Label);

internal static class ProfileInfo
{
    internal static readonly IReadOnlySet<string> Categories = new HashSet<string>(StringComparer.Ordinal)
    {
        "restaurant", "bar", "cafe", "club", "venue", "shop", "culture", "sports", "community", "education", "media", "other",
    };

    internal static VerificationBadge? Badge(User user) =>
        user.VerificationType is { } type && user.VerificationLabel is { } label ? new(type, label) : null;

    internal static string[]? Links(User user) =>
        user.VerificationType is not null && user.LinksJson is { } links ? JsonSerializer.Deserialize<string[]>(links) : null;

    internal static bool TryNormalize(ProfileInfoRequest request, out ProfileInfoRequest result)
    {
        result = request with
        {
            Bio = Clean(request.Bio),
            Category = Clean(request.Category),
            PublicAddress = Clean(request.PublicAddress),
        };
        if (result.Bio is { } bio && (bio.Length > 300 || bio.Replace("\r\n", "\n").Count(character => character is '\r' or '\n') > 5)
            || result.Category is { } category && !Categories.Contains(category)
            || result.PublicAddress is { Length: > 200 }
            || request.Links is { Length: > 3 })
        {
            return false;
        }

        string? website = null;
        if (Clean(request.WebsiteUrl) is { } input && !TryUrl(input, out website)) return false;

        List<string> links = [];
        foreach (var link in request.Links ?? [])
        {
            if (!TryUrl(link?.Trim(), out var normalized) || normalized is null) return false;
            if (!links.Contains(normalized, StringComparer.Ordinal)) links.Add(normalized);
        }
        result = result with { WebsiteUrl = website, Links = request.Links is null ? null : links.ToArray() };
        return true;
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    internal static bool TryUrl(string? value, out string? normalized)
    {
        normalized = null;
        if (value is not { Length: > 0 and <= 300 } || value.Any(char.IsControl)
            || !Uri.TryCreate(value, UriKind.Absolute, out var uri)
            || uri.Scheme != Uri.UriSchemeHttps || uri.HostNameType != UriHostNameType.Dns
            || uri.UserInfo.Length != 0 || !uri.IsWellFormedOriginalString())
        {
            return false;
        }
        normalized = uri.AbsoluteUri;
        return normalized.Length <= 300;
    }
}
