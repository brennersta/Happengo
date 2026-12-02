using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Happengo.Api.Identity;

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.ToTable("users", table =>
        {
            table.HasCheckConstraint("ck_users_verification_type", "verification_type IN ('business', 'organization', 'person')");
            table.HasCheckConstraint("ck_users_verification_fields",
                "(verification_type IS NULL AND verification_label IS NULL AND verified_at IS NULL) OR " +
                "(verification_type IS NOT NULL AND verification_label IS NOT NULL AND verified_at IS NOT NULL)");
            table.HasCheckConstraint("ck_users_language", "language IS NULL OR language IN ('en', 'pt-BR')");
            table.HasCheckConstraint("ck_users_suspension", "suspended_at IS NOT NULL OR (suspended_until IS NULL AND suspension_reason IS NULL)");
        });
        builder.Property(user => user.SuspensionReason).HasMaxLength(500);

        builder.Property(user => user.Issuer).HasMaxLength(500).IsRequired();
        builder.Property(user => user.Subject).HasMaxLength(200).IsRequired();
        builder.Property(user => user.DisplayName).HasMaxLength(200);
        builder.Property(user => user.Email).HasMaxLength(320);
        // Legacy profile photo column retained until a later migration.
        builder.Property(user => user.ProfilePhotoUrl).HasMaxLength(2000);
        builder.Property(user => user.AvatarBlobName).HasMaxLength(1024);
        builder.Property(user => user.AvatarThumbBlobName).HasMaxLength(1024);
        builder.Property(user => user.VerificationType).HasMaxLength(16);
        builder.Property(user => user.VerificationLabel).HasMaxLength(40);
        builder.Property(user => user.Bio).HasMaxLength(300);
        builder.Property(user => user.Category).HasMaxLength(24);
        builder.Property(user => user.WebsiteUrl).HasMaxLength(300);
        builder.Property(user => user.LinksJson).HasColumnName("links").HasColumnType("jsonb");
        builder.Property(user => user.PublicAddress).HasMaxLength(200);
        builder.HasOne<User>().WithMany().HasForeignKey(user => user.VerifiedBy).OnDelete(DeleteBehavior.SetNull);
        builder.Property(user => user.Language).HasMaxLength(8);
        builder.Property(user => user.ShareAttendanceWithFriends).HasDefaultValue(true).IsRequired();
        builder.Property(user => user.IsModerator).HasDefaultValue(false).IsRequired();

        builder.HasIndex(user => user.LastSeenAt);
        builder.HasIndex(user => new { user.Issuer, user.Subject }).IsUnique();
    }
}
