using System.Text.Json.Serialization;
using NodaTime;

namespace Happengo.Api.Reports;

internal sealed class Report
{
    public Guid Id { get; set; }
    public Guid ReporterUserId { get; set; }
    public ReportTargetType TargetType { get; set; }
    public Guid TargetId { get; set; }
    public ReportReason Reason { get; set; }
    public Guid? ContextEventId { get; set; }
    public Instant? ResolvedAt { get; set; }
    public string? Resolution { get; set; }
    public Guid? ResolvedBy { get; set; }
    public Instant CreatedAt { get; set; }
}

public enum ReportTargetType
{
    [JsonStringEnumMemberName("event")] Event,
    [JsonStringEnumMemberName("incident")] Incident,
    [JsonStringEnumMemberName("comment")] Comment,
    [JsonStringEnumMemberName("photo")] Photo,
    [JsonStringEnumMemberName("user")] User,
}

public enum ReportReason
{
    [JsonStringEnumMemberName("inappropriate_content")] InappropriateContent,
    [JsonStringEnumMemberName("spam_scam")] SpamScam,
    [JsonStringEnumMemberName("fake_misleading")] FakeMisleading,
    [JsonStringEnumMemberName("harassment_unsafe")] HarassmentUnsafe,
}
