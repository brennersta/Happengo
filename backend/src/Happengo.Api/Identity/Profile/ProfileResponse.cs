namespace Happengo.Api.Identity.Profile;

public sealed record ProfileResponse(Guid Id, string? DisplayName, bool ShareAttendanceWithFriends, bool IsModerator,
    bool IsSuspended, DateTimeOffset? SuspendedUntil, VerificationBadge? Verification = null, string? AvatarUrl = null,
    string? Bio = null, string? Category = null, string? WebsiteUrl = null, string[]? Links = null, string? PublicAddress = null, bool IsImportAdmin = false);
