using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NodaTime;

namespace Happengo.Api.Moderation;

internal sealed class ModerationAction
{
    public Guid Id { get; set; }
    public Guid? ActorUserId { get; set; }
    public string TargetType { get; set; } = "";
    public Guid TargetId { get; set; }
    public string Action { get; set; } = "";
    public string Reason { get; set; } = "";
    public Instant At { get; set; }
}

internal sealed class ModerationActionConfiguration : IEntityTypeConfiguration<ModerationAction>
{
    public void Configure(EntityTypeBuilder<ModerationAction> builder)
    {
        builder.ToTable("moderation_actions", table =>
        {
            table.HasCheckConstraint("ck_moderation_actions_target_type", "target_type IN ('event', 'incident', 'comment', 'photo', 'user')");
            table.HasCheckConstraint("ck_moderation_actions_action", "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event', 'suspend_user', 'unsuspend_user', 'auto_hide_comment', 'hide_comment', 'restore_comment', 'restore_photo', 'remove_photo', 'auto_hide_photo', 'delete_reported_comment', 'delete_reported_photo', 'remove_avatar', 'clear_profile', 'verify_user', 'update_verification', 'unverify_user', 'approve_verification_request', 'reject_verification_request', 'import_event', 'publish_import', 'reject_import')");
            table.HasCheckConstraint("ck_moderation_actions_actor", "actor_user_id IS NOT NULL OR left(action, 5) = 'auto_' OR action = 'import_event'");
            table.HasCheckConstraint("ck_moderation_actions_reason", "char_length(reason) BETWEEN 1 AND 500");
        });
        builder.HasKey(row => row.Id);
        builder.Property(row => row.Id).HasDefaultValueSql("gen_random_uuid()");
        builder.Property(row => row.TargetType).HasMaxLength(16).IsRequired();
        builder.Property(row => row.Action).HasMaxLength(32).IsRequired();
        builder.Property(row => row.Reason).HasMaxLength(500).IsRequired();
        builder.HasIndex(row => new { row.TargetType, row.TargetId, row.At });
    }
}

public static class ModerationAudit
{
    public static void Record(HappengoDbContext db, Guid? actor, string targetType, Guid targetId, string action, string reason, Instant at) =>
        db.ModerationActions.Add(new ModerationAction
        {
            Id = Guid.NewGuid(),
            ActorUserId = actor,
            TargetType = targetType,
            TargetId = targetId,
            Action = action,
            Reason = reason,
            At = at,
        });
}
