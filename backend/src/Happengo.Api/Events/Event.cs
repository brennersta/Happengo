using NetTopologySuite.Geometries;
using NodaTime;

namespace Happengo.Api.Events;

/// <summary>
/// Happening now and ended are computed from the clock (ADR 0003); cancellation is an explicit stored event state.
/// </summary>
internal sealed class Event
{
    public Guid Id { get; set; }

    public Guid? OwnerId { get; set; }

    public bool Imported { get; set; }
    public string? SourceName { get; set; }
    public string? SourceUrl { get; set; }
    public string? SourceLicense { get; set; }
    public string? OrganiserName { get; set; }
    public string PublishState { get; set; } = "published";

    public string Title { get; set; } = "";

    public string? Description { get; set; }

    public string? ExternalUrl { get; set; }

    public Instant StartAt { get; set; }

    public Instant EndAt { get; set; }

    public string TimeZoneId { get; set; } = "";

    public Point Location { get; set; } = null!;

    public string Address { get; set; } = "";

    public EventVisibility Visibility { get; set; }

    /// <summary>
    /// SHA-256 of the canonical base64url share token.
    /// </summary>
    public byte[] ShareTokenHash { get; set; } = [];

    // Used only by the owner share-link endpoints. Token-based reads compare the hash.
    public string? OwnerShareToken { get; set; }

    public ApprovalMode ApprovalMode { get; set; }

    public string? CoverBlobName { get; set; }

    public List<EventTag> Tags { get; set; } = [];
    public List<string> Languages { get; set; } = [];

    public Instant CreatedAt { get; set; }

    public Instant UpdatedAt { get; set; }

    public Instant? CancelledAt { get; set; }

    public bool PhotosEnabled { get; set; } = true;

    public bool CommentsEnabled { get; set; } = true;

    public Instant? HiddenAt { get; set; }

    public string? HideSource { get; set; }

    public string? HideReason { get; set; }
}
