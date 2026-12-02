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
                name: "ck_reports_target_type",
                table: "reports");

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_target_type",
                table: "moderation_actions");

            migrationBuilder.AddColumn<Instant>(
                name: "last_seen_at",
                table: "users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Instant>(
                name: "suspended_at",
                table: "users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Instant>(
                name: "suspended_until",
                table: "users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "suspension_reason",
                table: "users",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "context_event_id",
                table: "reports",
                type: "uuid",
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

            migrationBuilder.AddColumn<bool>(
                name: "comments_enabled",
                table: "events",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<string>(
                name: "hide_source",
                table: "events",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "photos_enabled",
                table: "events",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<Instant>(
                name: "hidden_at",
                table: "comments",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "hide_reason",
                table: "comments",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "hide_source",
                table: "comments",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "event_photos",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    event_id = table.Column<Guid>(type: "uuid", nullable: false),
                    position = table.Column<short>(type: "smallint", nullable: false),
                    blob_name = table.Column<string>(type: "character varying(1024)", maxLength: 1024, nullable: false),
                    thumb_blob_name = table.Column<string>(type: "character varying(1024)", maxLength: 1024, nullable: true),
                    width = table.Column<int>(type: "integer", nullable: true),
                    height = table.Column<int>(type: "integer", nullable: true),
                    bytes = table.Column<int>(type: "integer", nullable: true),
                    created_at = table.Column<Instant>(type: "timestamp with time zone", nullable: false),
                    uploaded_by = table.Column<Guid>(type: "uuid", nullable: false),
                    hidden_at = table.Column<Instant>(type: "timestamp with time zone", nullable: true),
                    hide_reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    hide_source = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_event_photos", x => x.id);
                    table.CheckConstraint("ck_event_photos_hide_source", "(hidden_at IS NULL AND hide_source IS NULL) OR (hidden_at IS NOT NULL AND hide_source IS NOT NULL AND hide_source IN ('moderator', 'auto_reports'))");
                    table.CheckConstraint("ck_event_photos_position", "position BETWEEN 0 AND 9");
                    table.ForeignKey(
                        name: "fk_event_photos_events_event_id",
                        column: x => x.event_id,
                        principalTable: "events",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_event_photos_users_uploaded_by",
                        column: x => x.uploaded_by,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_users_last_seen_at",
                table: "users",
                column: "last_seen_at");

            migrationBuilder.AddCheckConstraint(
                name: "ck_users_suspension",
                table: "users",
                sql: "suspended_at IS NOT NULL OR (suspended_until IS NULL AND suspension_reason IS NULL)");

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
                name: "ck_reports_target_type",
                table: "reports",
                sql: "target_type IN ('event', 'incident', 'comment', 'photo', 'user')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event', 'suspend_user', 'unsuspend_user', 'auto_hide_comment', 'hide_comment', 'restore_comment', 'restore_photo', 'remove_photo', 'auto_hide_photo')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_actor",
                table: "moderation_actions",
                sql: "actor_user_id IS NOT NULL OR left(action, 5) = 'auto_'");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_target_type",
                table: "moderation_actions",
                sql: "target_type IN ('event', 'incident', 'comment', 'photo', 'user')");

            migrationBuilder.Sql("UPDATE events SET hide_source = 'moderator' WHERE hidden_at IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_events_hide_source",
                table: "events",
                sql: "(hidden_at IS NULL AND hide_source IS NULL) OR (hidden_at IS NOT NULL AND hide_source IS NOT NULL AND hide_source IN ('moderator', 'auto_reports'))");

            migrationBuilder.AddCheckConstraint(
                name: "ck_comments_hide_source",
                table: "comments",
                sql: "(hidden_at IS NULL AND hide_source IS NULL) OR (hidden_at IS NOT NULL AND hide_source IS NOT NULL AND hide_source IN ('moderator', 'auto_reports'))");

            migrationBuilder.CreateIndex(
                name: "ix_event_photos_blob_name",
                table: "event_photos",
                column: "blob_name",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_event_photos_event_id_position",
                table: "event_photos",
                columns: new[] { "event_id", "position" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_event_photos_uploaded_by",
                table: "event_photos",
                column: "uploaded_by");

            migrationBuilder.AddForeignKey(
                name: "fk_reports_users_resolved_by",
                table: "reports",
                column: "resolved_by",
                principalTable: "users",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
            migrationBuilder.Sql("""
                UPDATE reports r SET resolved_at = e.hidden_at, resolution = 'actioned'
                FROM events e WHERE r.target_type = 'event' AND r.target_id = e.id AND e.hidden_at IS NOT NULL
                """);
            migrationBuilder.Sql("""
                UPDATE reports r SET resolved_at = i.closed_at, resolution = 'actioned'
                FROM incidents i WHERE r.target_type = 'incident' AND r.target_id = i.id AND i.closed_at IS NOT NULL
                """);

            migrationBuilder.Sql("""
                INSERT INTO event_photos (id, event_id, position, blob_name, created_at, uploaded_by)
                SELECT gen_random_uuid(), id, 0, cover_blob_name, created_at, owner_id
                FROM events WHERE cover_blob_name IS NOT NULL
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_reports_users_resolved_by",
                table: "reports");

            migrationBuilder.DropTable(
                name: "event_photos");

            migrationBuilder.DropIndex(
                name: "ix_users_last_seen_at",
                table: "users");

            migrationBuilder.DropCheckConstraint(
                name: "ck_users_suspension",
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
                name: "ck_reports_target_type",
                table: "reports");

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_actor",
                table: "moderation_actions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_target_type",
                table: "moderation_actions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_events_hide_source",
                table: "events");

            migrationBuilder.DropCheckConstraint(
                name: "ck_comments_hide_source",
                table: "comments");

            migrationBuilder.DropColumn(
                name: "last_seen_at",
                table: "users");

            migrationBuilder.DropColumn(
                name: "suspended_at",
                table: "users");

            migrationBuilder.DropColumn(
                name: "suspended_until",
                table: "users");

            migrationBuilder.DropColumn(
                name: "suspension_reason",
                table: "users");

            migrationBuilder.DropColumn(
                name: "context_event_id",
                table: "reports");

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
                name: "comments_enabled",
                table: "events");

            migrationBuilder.DropColumn(
                name: "hide_source",
                table: "events");

            migrationBuilder.DropColumn(
                name: "photos_enabled",
                table: "events");

            migrationBuilder.DropColumn(
                name: "hidden_at",
                table: "comments");

            migrationBuilder.DropColumn(
                name: "hide_reason",
                table: "comments");

            migrationBuilder.DropColumn(
                name: "hide_source",
                table: "comments");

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
                name: "ck_reports_target_type",
                table: "reports",
                sql: "target_type IN ('event', 'incident')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_target_type",
                table: "moderation_actions",
                sql: "target_type IN ('event', 'incident')");
        }
    }
}
