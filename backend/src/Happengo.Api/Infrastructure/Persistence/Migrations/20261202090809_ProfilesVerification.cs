using System;
using Microsoft.EntityFrameworkCore.Migrations;
using NodaTime;

#nullable disable

namespace Happengo.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ProfilesVerification : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.AddColumn<string>(
                name: "avatar_blob_name",
                table: "users",
                type: "character varying(1024)",
                maxLength: 1024,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "avatar_thumb_blob_name",
                table: "users",
                type: "character varying(1024)",
                maxLength: 1024,
                nullable: true);

            migrationBuilder.AddColumn<Instant>(
                name: "avatar_updated_at",
                table: "users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "bio",
                table: "users",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "category",
                table: "users",
                type: "character varying(24)",
                maxLength: 24,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "links",
                table: "users",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "public_address",
                table: "users",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "verification_label",
                table: "users",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "verification_type",
                table: "users",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<Instant>(
                name: "verified_at",
                table: "users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "verified_by",
                table: "users",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "website_url",
                table: "users",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_users_verified_by",
                table: "users",
                column: "verified_by");

            migrationBuilder.AddCheckConstraint(
                name: "ck_users_verification_fields",
                table: "users",
                sql: "(verification_type IS NULL AND verification_label IS NULL AND verified_at IS NULL) OR (verification_type IS NOT NULL AND verification_label IS NOT NULL AND verified_at IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_users_verification_type",
                table: "users",
                sql: "verification_type IN ('business', 'organization', 'person')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event', 'suspend_user', 'unsuspend_user', 'auto_hide_comment', 'hide_comment', 'restore_comment', 'restore_photo', 'remove_photo', 'auto_hide_photo', 'delete_reported_comment', 'delete_reported_photo', 'remove_avatar', 'clear_profile', 'verify_user', 'update_verification', 'unverify_user')");

            migrationBuilder.AddForeignKey(
                name: "fk_users_users_verified_by",
                table: "users",
                column: "verified_by",
                principalTable: "users",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_users_users_verified_by",
                table: "users");

            migrationBuilder.DropIndex(
                name: "ix_users_verified_by",
                table: "users");

            migrationBuilder.DropCheckConstraint(
                name: "ck_users_verification_fields",
                table: "users");

            migrationBuilder.DropCheckConstraint(
                name: "ck_users_verification_type",
                table: "users");

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions");

            migrationBuilder.DropColumn(
                name: "avatar_blob_name",
                table: "users");

            migrationBuilder.DropColumn(
                name: "avatar_thumb_blob_name",
                table: "users");

            migrationBuilder.DropColumn(
                name: "avatar_updated_at",
                table: "users");

            migrationBuilder.DropColumn(
                name: "bio",
                table: "users");

            migrationBuilder.DropColumn(
                name: "category",
                table: "users");

            migrationBuilder.DropColumn(
                name: "links",
                table: "users");

            migrationBuilder.DropColumn(
                name: "public_address",
                table: "users");

            migrationBuilder.DropColumn(
                name: "verification_label",
                table: "users");

            migrationBuilder.DropColumn(
                name: "verification_type",
                table: "users");

            migrationBuilder.DropColumn(
                name: "verified_at",
                table: "users");

            migrationBuilder.DropColumn(
                name: "verified_by",
                table: "users");

            migrationBuilder.DropColumn(
                name: "website_url",
                table: "users");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_action",
                table: "moderation_actions",
                sql: "action IN ('hide_event', 'close_incident', 'auto_hide_event', 'dismiss_reports', 'restore_event', 'suspend_user', 'unsuspend_user', 'auto_hide_comment', 'hide_comment', 'restore_comment', 'restore_photo', 'remove_photo', 'auto_hide_photo', 'delete_reported_comment', 'delete_reported_photo')");
        }
    }
}
