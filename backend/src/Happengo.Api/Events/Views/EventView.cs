using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NodaTime;

namespace Happengo.Api.Events.Views;

internal sealed class EventView
{
    internal const string Preview = "preview";
    internal const string Page = "page";

    public Guid Id { get; set; }
    public Guid EventId { get; set; }
    public required string Kind { get; set; }
    public required string ViewerKey { get; set; }
    public LocalDate ViewedOn { get; set; }
    public Instant CreatedAt { get; set; }
}

internal sealed class EventViewConfiguration : IEntityTypeConfiguration<EventView>
{
    public void Configure(EntityTypeBuilder<EventView> builder)
    {
        builder.ToTable("event_views", table =>
        {
            table.HasCheckConstraint("ck_event_views_kind", "kind IN ('preview', 'page')");
            table.HasCheckConstraint("ck_event_views_viewer_key", "char_length(viewer_key) >= 3");
        });
        builder.Property(row => row.ViewerKey).HasMaxLength(64);
        builder.HasOne<Event>().WithMany().HasForeignKey(row => row.EventId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(row => new { row.EventId, row.Kind, row.ViewerKey, row.ViewedOn }).IsUnique();
        builder.HasIndex(row => new { row.EventId, row.CreatedAt });
    }
}
