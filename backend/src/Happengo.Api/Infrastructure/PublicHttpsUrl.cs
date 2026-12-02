namespace Happengo.Api.Infrastructure;

internal static class PublicHttpsUrl
{
    internal static bool TryNormalize(string? value, out string? normalized)
    {
        normalized = null;
        value = value?.Trim();
        if (value is not { Length: > 0 and <= 300 } || value.Any(char.IsControl)
            || !Uri.TryCreate(value, UriKind.Absolute, out var uri)
            || uri.Scheme != Uri.UriSchemeHttps || uri.HostNameType != UriHostNameType.Dns
            || !uri.IdnHost.TrimEnd('.').Contains('.')
            || uri.IdnHost.TrimEnd('.').EndsWith(".localhost", StringComparison.OrdinalIgnoreCase)
            || uri.IdnHost.TrimEnd('.').EndsWith(".local", StringComparison.OrdinalIgnoreCase)
            || uri.UserInfo.Length != 0 || !uri.IsWellFormedOriginalString())
        {
            return false;
        }
        normalized = uri.AbsoluteUri;
        return normalized.Length <= 300;
    }

    internal static bool TryNormalizeOptional(string? value, out string? normalized)
    {
        normalized = null;
        return string.IsNullOrWhiteSpace(value) || TryNormalize(value, out normalized);
    }
}
