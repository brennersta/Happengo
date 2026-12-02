using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NodaTime;

namespace Happengo.Api.Identity.VerificationRequests;

internal sealed class VerificationRequest
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public required string Type { get; set; }
    public required string RequestedLabel { get; set; }
    public required string ProofUrl { get; set; }
    public required string Message { get; set; }
    public string Status { get; set; } = "pending";
    public Instant CreatedAt { get; set; }
    public Instant UpdatedAt { get; set; }
    public Instant? DecidedAt { get; set; }
    public Guid? DecidedBy { get; set; }
    public string? DecisionReason { get; set; }

    internal void Decide(string status, Guid moderator, string reason, Instant now)
    {
        Status = status;
        DecidedAt = UpdatedAt = now;
        DecidedBy = moderator;
        DecisionReason = reason;
    }
}

internal sealed class VerificationRequestConfiguration : IEntityTypeConfiguration<VerificationRequest>
{
    public void Configure(EntityTypeBuilder<VerificationRequest> builder)
    {
        builder.ToTable("verification_requests", table =>
        {
            table.HasCheckConstraint("ck_verification_requests_type", "type IN ('business', 'organization', 'person')");
            table.HasCheckConstraint("ck_verification_requests_status", "status IN ('pending', 'approved', 'rejected')");
            table.HasCheckConstraint("ck_verification_requests_label", "char_length(requested_label) BETWEEN 2 AND 40");
            table.HasCheckConstraint("ck_verification_requests_message", "char_length(message) BETWEEN 1 AND 500");
            table.HasCheckConstraint("ck_verification_requests_reason", "char_length(decision_reason) BETWEEN 1 AND 500");
            table.HasCheckConstraint("ck_verification_requests_decision",
                "(status = 'pending' AND decided_at IS NULL AND decided_by IS NULL AND decision_reason IS NULL) OR " +
                "(status <> 'pending' AND decided_at IS NOT NULL AND decided_by IS NOT NULL AND decision_reason IS NOT NULL)");
        });
        builder.Property(row => row.Type).HasMaxLength(16);
        builder.Property(row => row.RequestedLabel).HasMaxLength(40);
        builder.Property(row => row.ProofUrl).HasMaxLength(300);
        builder.Property(row => row.Message).HasMaxLength(500);
        builder.Property(row => row.Status).HasMaxLength(16);
        builder.Property(row => row.DecisionReason).HasMaxLength(500);
        builder.HasOne<User>().WithMany().HasForeignKey(row => row.UserId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(row => row.DecidedBy).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(row => row.UserId).IsUnique().HasFilter("status = 'pending'");
        builder.HasIndex(row => new { row.UserId, row.CreatedAt }).IsDescending(false, true);
        builder.HasIndex(row => new { row.Status, row.CreatedAt });
    }
}
