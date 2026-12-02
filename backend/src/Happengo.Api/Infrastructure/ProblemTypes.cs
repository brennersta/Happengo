namespace Happengo.Api.Infrastructure;

/// <summary>
/// Stable ProblemDetails type codes (ADR 0009). They are URIs so the payload stays RFC 9457.
/// The client translates the code; the server does not localize it.
/// </summary>
public static class ProblemTypes
{
    public const string InvalidBbox = "https://happengo.app/problems/invalid-bbox";
    public const string InvalidTags = "https://happengo.app/problems/invalid-tags";
    public const string InvalidDateRange = "https://happengo.app/problems/invalid-date-range";
    public const string InvalidEvent = "https://happengo.app/problems/invalid-event";
    public const string PhotoNotFound = "https://happengo.app/problems/photo-not-found";
    public const string NotFound = "https://happengo.app/problems/not-found";
    public const string Unauthorized = "https://happengo.app/problems/unauthorized";
    public const string InvalidComment = "https://happengo.app/problems/invalid-comment";
    public const string Forbidden = "https://happengo.app/problems/forbidden";
    public const string InvalidAttendance = "https://happengo.app/problems/invalid-attendance";
    public const string EventConflict = "https://happengo.app/problems/event-conflict";
    public const string InvalidFriend = "https://happengo.app/problems/invalid-friend";
    public const string InvalidProfile = "https://happengo.app/problems/invalid-profile";
    public const string InvalidIncident = "https://happengo.app/problems/invalid-incident";
    public const string IncidentConflict = "https://happengo.app/problems/incident-conflict";
    public const string IncidentRateLimited = "https://happengo.app/problems/incident-rate-limited";
    public const string InvalidReport = "https://happengo.app/problems/invalid-report";
    public const string AccountSuspended = "https://happengo.app/problems/account-suspended";
    public const string OwnContent = "https://happengo.app/problems/own-content";
    public const string ReportRateLimited = "https://happengo.app/problems/report-rate-limited";
    public const string VerificationRequestConflict = "https://happengo.app/problems/verification-request-conflict";
    public const string VerificationRequestRateLimited = "https://happengo.app/problems/verification-request-rate-limited";
    public const string ReportConflict = "https://happengo.app/problems/report-conflict";
    public const string InvalidModerationAction = "https://happengo.app/problems/invalid-moderation-action";
    public const string ModerationConflict = "https://happengo.app/problems/moderation-conflict";
    public const string RateLimited = "https://happengo.app/problems/rate-limited";
    public const string Internal = "https://happengo.app/problems/internal-error";

    public static string ForStatus(int? status) => status switch
    {
        StatusCodes.Status400BadRequest => "https://happengo.app/problems/bad-request",
        StatusCodes.Status401Unauthorized => Unauthorized,
        StatusCodes.Status403Forbidden => Forbidden,
        StatusCodes.Status404NotFound => NotFound,
        StatusCodes.Status429TooManyRequests => RateLimited,
        _ => Internal,
    };
}
