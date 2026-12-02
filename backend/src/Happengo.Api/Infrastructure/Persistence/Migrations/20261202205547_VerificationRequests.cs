using System;
using Microsoft.EntityFrameworkCore.Migrations;
using NodaTime;

#nullable disable

namespace Happengo.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class VerificationRequests : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.CreateTable(
                name: "verification_requests",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    type = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    requested_label = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    proof_url = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    message = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    created_at = table.Column<Instant>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<Instant>(type: "timestamp with time zone", nullable: false),
                    decided_at = table.Column<Instant>(type: "timestamp with time zone", nullable: true),
                    decided_by = table.Column<Guid>(type: "uuid", nullable: true),
                    decision_reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_verification_requests", x => x.id);
                    table.CheckConstraint("ck_verification_requests_decision", "(status = 'pending' AND decided_at IS NULL AND decided_by IS NULL AND decision_reason IS NULL) OR (status <> 'pending' AND decided_at IS NOT NULL AND decided_by IS NOT NULL AND decision_reason IS NOT NULL)");
                    table.CheckConstraint("ck_verification_requests_label", "char_length(requested_label) BETWEEN 2 AND 40");
                    table.CheckConstraint("ck_verification_requests_message", "char_length(message) BETWEEN 1 AND 500");
                    table.CheckConstraint("ck_verification_requests_reason", "char_length(decision_reason) BETWEEN 1 AND 500");
                    table.CheckConstraint("ck_verification_requests_status", "status IN ('pending', 'approved', 'rejected')");
                    table.CheckConstraint("ck_verification_requests_type", "type IN ('business', 'organization', 'person')");
                    table.ForeignKey(
                        name: "fk_verification_requests_users_decided_by",
                        column: x => x.decided_by,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_verification_requests_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event', 'suspend_user', 'unsuspend_user', 'auto_hide_comment', 'hide_comment', 'restore_comment', 'restore_photo', 'remove_photo', 'auto_hide_photo', 'delete_reported_comment', 'delete_reported_photo', 'remove_avatar', 'clear_profile', 'verify_user', 'update_verification', 'unverify_user', 'approve_verification_request', 'reject_verification_request')");

            migrationBuilder.CreateIndex(
                name: "ix_verification_requests_decided_by",
                table: "verification_requests",
                column: "decided_by");

            migrationBuilder.CreateIndex(
                name: "ix_verification_requests_status_created_at",
                table: "verification_requests",
                columns: new[] { "status", "created_at" });

            migrationBuilder.CreateIndex(
                name: "ix_verification_requests_user_id",
                table: "verification_requests",
                column: "user_id",
                unique: true,
                filter: "status = 'pending'");

            migrationBuilder.CreateIndex(
                name: "ix_verification_requests_user_id_created_at",
                table: "verification_requests",
                columns: new[] { "user_id", "created_at" },
                descending: new[] { false, true });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "verification_requests");

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event', 'suspend_user', 'unsuspend_user', 'auto_hide_comment', 'hide_comment', 'restore_comment', 'restore_photo', 'remove_photo', 'auto_hide_photo', 'delete_reported_comment', 'delete_reported_photo', 'remove_avatar', 'clear_profile', 'verify_user', 'update_verification', 'unverify_user')");
        }
    }
}
