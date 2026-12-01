using Happengo.Api.Attendance;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Media;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events;

public sealed record EventCoverState(string? BlobName, Instant EndAt, bool Cancelled);

public static class EventCoverAccess
{
    public static Task<EventCoverState?> FindAsync(HappengoDbContext db, Guid id, Guid owner, CancellationToken cancellationToken) =>
        db.Events.AsNoTracking().Where(e => e.Id == id && e.OwnerId == owner)
            .Select(e => new EventCoverState(e.CoverBlobName, e.EndAt, e.CancelledAt != null))
            .SingleOrDefaultAsync(cancellationToken);

    public static async Task<EventResponse?> SetAsync(
        HappengoDbContext db, Guid id, Guid owner, string? previous, string? name,
        Instant now, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
    {
        var changed = await db.Events
            .Where(e => e.Id == id && e.OwnerId == owner && e.EndAt > now && e.CancelledAt == null && e.CoverBlobName == previous)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(e => e.CoverBlobName, name)
                .SetProperty(e => e.UpdatedAt, now), cancellationToken);
        if (changed == 0) return null;

        var row = await db.Events.AsNoTracking().SingleAsync(e => e.Id == id, cancellationToken);
        var counts = await AttendanceAccess.AttendingCountsAsync(db, [id], cancellationToken);
        var responses = await new[] { row }.ToResponsesAsync(db, owner, now, counts, storage, loggerFactory, cancellationToken);
        return responses[0];
    }
}
