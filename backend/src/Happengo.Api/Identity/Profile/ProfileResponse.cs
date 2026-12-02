namespace Happengo.Api.Identity.Profile;

public sealed record ProfileResponse(Guid Id, string? DisplayName, bool ShareAttendanceWithFriends, bool IsModerator, bool IsSuspended, DateTimeOffset? SuspendedUntil);
