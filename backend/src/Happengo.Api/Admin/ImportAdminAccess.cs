using System.Security.Claims;

namespace Happengo.Api.Admin;

public static class ImportAdminAccess
{
    internal const string Policy = "event-import-admin";

    public static bool IsAdmin(ClaimsPrincipal user, IConfiguration configuration) =>
        user.Identity?.IsAuthenticated == true
        && !string.IsNullOrWhiteSpace(user.FindFirst("iss")?.Value)
        && user.FindFirst("sub")?.Value is { Length: > 0 } subject
        && (configuration.GetSection("Admin:ImportUserIds").Get<string[]>() ?? [])
            .Any(value => string.Equals(value?.Trim(), subject, StringComparison.Ordinal));
}
