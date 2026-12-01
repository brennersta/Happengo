using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NodaTime;

namespace Happengo.Api.Interest;

internal sealed class EventInterest
{
    public Guid Id { get; set; }
    public Guid EventId { get; set; }
    public Guid UserId { get; set; }
    public Instant CreatedAt { get; set; }
}

internal sealed class EventInterestConfiguration : IEntityTypeConfiguration<EventInterest>
{
    public void Configure(EntityTypeBuilder<EventInterest> builder)
    {
        builder.ToTable("event_interests");
        builder.HasIndex(row => new { row.EventId, row.UserId }).IsUnique();
    }
}
