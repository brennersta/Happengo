using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Happengo.Api.Identity;

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.ToTable("users", table =>
        {
            table.HasCheckConstraint("ck_users_language", "language IS NULL OR language IN ('en', 'pt-BR')");
            table.HasCheckConstraint("ck_users_suspension", "suspended_at IS NOT NULL OR (suspended_until IS NULL AND suspension_reason IS NULL)");
        });
        builder.Property(user => user.SuspensionReason).HasMaxLength(500);

        builder.Property(user => user.Issuer).HasMaxLength(500).IsRequired();
        builder.Property(user => user.Subject).HasMaxLength(200).IsRequired();
        builder.Property(user => user.DisplayName).HasMaxLength(200);
        builder.Property(user => user.Email).HasMaxLength(320);
        builder.Property(user => user.ProfilePhotoUrl).HasMaxLength(2000);
        builder.Property(user => user.Language).HasMaxLength(8);
        builder.Property(user => user.ShareAttendanceWithFriends).HasDefaultValue(true).IsRequired();
        builder.Property(user => user.IsModerator).HasDefaultValue(false).IsRequired();

        builder.HasIndex(user => user.LastSeenAt);
        builder.HasIndex(user => new { user.Issuer, user.Subject }).IsUnique();
    }
}
