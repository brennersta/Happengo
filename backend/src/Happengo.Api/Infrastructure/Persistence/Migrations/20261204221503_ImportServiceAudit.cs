using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Happengo.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ImportServiceAudit : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_actor",
                table: "moderation_actions");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_actor",
                table: "moderation_actions",
                sql: "actor_user_id IS NOT NULL OR left(action, 5) = 'auto_' OR action = 'import_event'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM moderation_actions WHERE action = 'import_event' AND actor_user_id IS NULL;");

            migrationBuilder.DropCheckConstraint(
                name: "ck_moderation_actions_actor",
                table: "moderation_actions");

            migrationBuilder.AddCheckConstraint(
                name: "ck_moderation_actions_actor",
                table: "moderation_actions",
                sql: "actor_user_id IS NOT NULL OR left(action, 5) = 'auto_'");
        }
    }
}
