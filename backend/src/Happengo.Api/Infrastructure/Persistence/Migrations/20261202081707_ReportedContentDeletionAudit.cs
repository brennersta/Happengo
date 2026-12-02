using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Happengo.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ReportedContentDeletionAudit : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event', 'suspend_user', 'unsuspend_user', 'auto_hide_comment', 'hide_comment', 'restore_comment', 'restore_photo', 'remove_photo', 'auto_hide_photo', 'delete_reported_comment', 'delete_reported_photo')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event', 'suspend_user', 'unsuspend_user', 'auto_hide_comment', 'hide_comment', 'restore_comment', 'restore_photo', 'remove_photo', 'auto_hide_photo')");
        }
    }
}
