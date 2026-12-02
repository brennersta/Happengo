using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Tests.Support;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Happengo.Api.Tests.Media;

public sealed class EventPhotoMigrationTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Existing_covers_and_moderator_hides_are_preserved_on_upgrade()
    {
        const string database = "happengo_gallery_upgrade";
        var connection = new NpgsqlConnectionStringBuilder(factory.Database.ConnectionString);
        await using var admin = new NpgsqlConnection(connection.ConnectionString);
        await admin.OpenAsync();
        await using (var create = new NpgsqlCommand("CREATE DATABASE happengo_gallery_upgrade", admin))
            await create.ExecuteNonQueryAsync();

        try
        {
            connection.Database = database;
            var options = new DbContextOptionsBuilder<HappengoDbContext>().UseHappengo(connection.ConnectionString).Options;
            await using var db = new HappengoDbContext(options);
            await db.Database.MigrateAsync("20261201172913_EventInterestAndShareLink");
            var user = Guid.CreateVersion7();
            var eventId = Guid.CreateVersion7();
            const string blob = "legacy-cover.jpg";
            var now = TestData.Now;
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO users (id, issuer, subject, created_at) VALUES ({user}, 'issuer', 'legacy', {now});
                INSERT INTO events (id, owner_id, title, start_at, end_at, time_zone_id, location, address,
                    visibility, share_token_hash, approval_mode, tags, created_at, updated_at, cover_blob_name, hidden_at, hide_reason)
                VALUES ({eventId}, {user}, 'Old event', {now}, {now} + INTERVAL '2 hours', 'Europe/Tallinn',
                    ST_SetSRID(ST_MakePoint(24.8, 59.45), 4326), 'Tallinn', 'public', digest('test', 'sha256'),
                    'open', ARRAY['Music']::text[], {now}, {now}, {blob}, {now}, 'Reviewed');
                """);
            await db.Database.MigrateAsync();

            var photo = await db.EventPhotos.SingleAsync();
            Assert.Equal(eventId, photo.EventId);
            Assert.Equal(user, photo.UploadedBy);
            Assert.Equal(0, photo.Position);
            Assert.Equal(blob, photo.BlobName);
            Assert.Null(photo.ThumbBlobName);
            var upgraded = await db.Events.SingleAsync();
            Assert.Equal("moderator", upgraded.HideSource);
            Assert.True(upgraded.PhotosEnabled);
            Assert.True(upgraded.CommentsEnabled);
            Assert.False(db.Database.HasPendingModelChanges());
        }
        finally
        {
            await using var drop = new NpgsqlCommand("DROP DATABASE IF EXISTS happengo_gallery_upgrade WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync();
        }
    }
}
