using System;
using Microsoft.EntityFrameworkCore.Migrations;
using NodaTime;

#nullable disable

namespace Happengo.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class EventViews : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "event_views",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    event_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "text", nullable: false),
                    viewer_key = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    viewed_on = table.Column<LocalDate>(type: "date", nullable: false),
                    created_at = table.Column<Instant>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_event_views", x => x.id);
                    table.CheckConstraint("ck_event_views_kind", "kind IN ('preview', 'page')");
                    table.CheckConstraint("ck_event_views_viewer_key", "char_length(viewer_key) >= 3");
                    table.ForeignKey(
                        name: "fk_event_views_events_event_id",
                        column: x => x.event_id,
                        principalTable: "events",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_event_views_event_id_created_at",
                table: "event_views",
                columns: new[] { "event_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "ix_event_views_event_id_kind_viewer_key_viewed_on",
                table: "event_views",
                columns: new[] { "event_id", "kind", "viewer_key", "viewed_on" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "event_views");
        }
    }
}
