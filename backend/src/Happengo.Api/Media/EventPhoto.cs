using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NodaTime;

namespace Happengo.Api.Media;

internal sealed class EventPhoto
{
    public Guid Id { get; set; }
    public Guid EventId { get; set; }
    public short Position { get; set; }
    public required string BlobName { get; set; }
    public string? ThumbBlobName { get; set; }
    public int? Width { get; set; }
    public int? Height { get; set; }
    public int? Bytes { get; set; }
    public Instant CreatedAt { get; set; }
    public Guid UploadedBy { get; set; }
    public Instant? HiddenAt { get; set; }
    public string? HideReason { get; set; }
    public string? HideSource { get; set; }
}

internal sealed class EventPhotoConfiguration : IEntityTypeConfiguration<EventPhoto>
{
    public void Configure(EntityTypeBuilder<EventPhoto> builder)
    {
        builder.ToTable("event_photos", table =>
        {
            table.HasCheckConstraint("ck_event_photos_position", "position BETWEEN 0 AND 9");
            table.HasCheckConstraint("ck_event_photos_hide_source", "(hidden_at IS NULL AND hide_source IS NULL) OR (hidden_at IS NOT NULL AND hide_source IS NOT NULL AND hide_source IN ('moderator', 'auto_reports'))");
        });
        builder.Property(row => row.BlobName).HasMaxLength(1024);
        builder.Property(row => row.ThumbBlobName).HasMaxLength(1024);
        builder.Property(row => row.HideReason).HasMaxLength(500);
        builder.Property(row => row.HideSource).HasMaxLength(16);
        builder.HasIndex(row => new { row.EventId, row.Position }).IsUnique();
        builder.HasIndex(row => row.BlobName).IsUnique();
        builder.HasIndex(row => row.UploadedBy);
    }
}
