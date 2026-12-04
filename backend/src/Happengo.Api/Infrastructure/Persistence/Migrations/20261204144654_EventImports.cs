using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Happengo.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class EventImports : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.AlterColumn<Guid>(
                name: "owner_id",
                table: "events",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<bool>(
                name: "imported",
                table: "events",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "organiser_name",
                table: "events",
                type: "character varying(160)",
                maxLength: 160,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "publish_state",
                table: "events",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "published");

            migrationBuilder.AddColumn<string>(
                name: "source_license",
                table: "events",
                type: "character varying(240)",
                maxLength: 240,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "source_name",
                table: "events",
                type: "character varying(160)",
                maxLength: 160,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "source_url",
                table: "events",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event', 'suspend_user', 'unsuspend_user', 'auto_hide_comment', 'hide_comment', 'restore_comment', 'restore_photo', 'remove_photo', 'auto_hide_photo', 'delete_reported_comment', 'delete_reported_photo', 'remove_avatar', 'clear_profile', 'verify_user', 'update_verification', 'unverify_user', 'approve_verification_request', 'reject_verification_request', 'import_event', 'publish_import', 'reject_import')");

            migrationBuilder.CreateIndex(
                name: "ix_events_source_url",
                table: "events",
                column: "source_url",
                unique: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_events_import",
                table: "events",
                sql: "(imported AND owner_id IS NULL AND visibility = 'public'\n AND source_name IS NOT NULL AND source_url IS NOT NULL\n AND publish_state IN ('pending', 'published', 'rejected'))\nOR (NOT imported AND owner_id IS NOT NULL AND publish_state = 'published'\n    AND source_name IS NULL AND source_url IS NULL AND source_license IS NULL AND organiser_name IS NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The previous schema requires a real owner and cannot represent imported events.
            migrationBuilder.Sql("""
                DELETE FROM reports
                WHERE (target_type = 'event' AND target_id IN (SELECT id FROM events WHERE imported))
                   OR context_event_id IN (SELECT id FROM events WHERE imported);
                DELETE FROM moderation_actions
                WHERE action IN ('import_event', 'publish_import', 'reject_import')
                   OR (target_type = 'event' AND target_id IN (SELECT id FROM events WHERE imported));
                DELETE FROM events WHERE imported;
                """);

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.DropIndex(
                name: "ix_events_source_url",
                table: "events");

            migrationBuilder.DropCheckConstraint(
                name: "ck_events_import",
                table: "events");

            migrationBuilder.DropColumn(
                name: "imported",
                table: "events");

            migrationBuilder.DropColumn(
                name: "organiser_name",
                table: "events");

            migrationBuilder.DropColumn(
                name: "publish_state",
                table: "events");

            migrationBuilder.DropColumn(
                name: "source_license",
                table: "events");

            migrationBuilder.DropColumn(
                name: "source_name",
                table: "events");

            migrationBuilder.DropColumn(
                name: "source_url",
                table: "events");

            migrationBuilder.AlterColumn<Guid>(
                name: "owner_id",
                table: "events",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event', 'suspend_user', 'unsuspend_user', 'auto_hide_comment', 'hide_comment', 'restore_comment', 'restore_photo', 'remove_photo', 'auto_hide_photo', 'delete_reported_comment', 'delete_reported_photo', 'remove_avatar', 'clear_profile', 'verify_user', 'update_verification', 'unverify_user', 'approve_verification_request', 'reject_verification_request')");
        }
    }
}
