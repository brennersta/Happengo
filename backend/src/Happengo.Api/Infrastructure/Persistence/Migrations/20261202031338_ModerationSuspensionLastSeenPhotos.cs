using System;
using Microsoft.EntityFrameworkCore.Migrations;
using NodaTime;

#nullable disable

namespace Happengo.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ModerationSuspensionLastSeenPhotos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.AddColumn<Instant>(
                name: "last_seen_at",
                table: "users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "resolution",
                table: "reports",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<Instant>(
                name: "resolved_at",
                table: "reports",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "resolved_by",
                table: "reports",
                type: "uuid",
                nullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "actor_user_id",
                table: "moderation_actions",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<string>(
                name: "hide_source",
                table: "events",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_users_last_seen_at",
                table: "users",
                column: "last_seen_at");

            migrationBuilder.CreateIndex(
                name: "ix_reports_resolved_by",
                table: "reports",
                column: "resolved_by");

            migrationBuilder.CreateIndex(
                name: "ix_reports_target_type_target_id",
                table: "reports",
                columns: new[] { "target_type", "target_id" },
                filter: "resolved_at IS NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_reports_resolution",
                table: "reports",
                sql: "(resolved_at IS NULL AND resolution IS NULL AND resolved_by IS NULL) OR (resolved_at IS NOT NULL AND resolution IS NOT NULL AND resolution IN ('dismissed', 'actioned'))");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_actor",
                table: "moderation_actions",
                sql: "actor_user_id IS NOT NULL OR left(action, 5) = 'auto_'");

            migrationBuilder.Sql("UPDATE events SET hide_source = 'moderator' WHERE hidden_at IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_events_hide_source",
                table: "events",
                sql: "(hidden_at IS NULL AND hide_source IS NULL) OR (hidden_at IS NOT NULL AND hide_source IS NOT NULL AND hide_source IN ('moderator', 'auto_reports'))");

            migrationBuilder.AddForeignKey(
                name: "fk_reports_users_resolved_by",
                table: "reports",
                column: "resolved_by",
                principalTable: "users",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_reports_users_resolved_by",
                table: "reports");

            migrationBuilder.DropIndex(
                name: "ix_users_last_seen_at",
                table: "users");

            migrationBuilder.DropIndex(
                name: "ix_reports_resolved_by",
                table: "reports");

            migrationBuilder.DropIndex(
                name: "ix_reports_target_type_target_id",
                table: "reports");

            migrationBuilder.DropCheckConstraint(
                name: "ck_reports_resolution",
                table: "reports");

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_actor",
                table: "moderation_actions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_events_hide_source",
                table: "events");

            migrationBuilder.DropColumn(
                name: "last_seen_at",
                table: "users");

            migrationBuilder.DropColumn(
                name: "resolution",
                table: "reports");

            migrationBuilder.DropColumn(
                name: "resolved_at",
                table: "reports");

            migrationBuilder.DropColumn(
                name: "resolved_by",
                table: "reports");

            migrationBuilder.DropColumn(
                name: "hide_source",
                table: "events");

            migrationBuilder.AlterColumn<Guid>(
                name: "actor_user_id",
                table: "moderation_actions",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident')");
        }
    }
}
