using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Happengo.Api.Interest;

public static class InterestAccess
{
    public static Task<int> CountAsync(HappengoDbContext db, CancellationToken ct) => db.EventInterests.CountAsync(ct);

    public static IQueryable<Guid> InterestedEventIds(HappengoDbContext db) =>
        db.EventInterests.Select(row => row.EventId);

    public static async Task<IReadOnlyDictionary<Guid, int>> CountsAsync(
        HappengoDbContext db, Guid[] eventIds, CancellationToken ct) =>
        eventIds.Length == 0 ? new Dictionary<Guid, int>() :
        await db.EventInterests.Where(row => eventIds.Contains(row.EventId))
            .GroupBy(row => row.EventId)
            .Select(group => new { EventId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(row => row.EventId, row => row.Count, ct);

    public static async Task<HashSet<Guid>> MarkedEventIdsAsync(
        HappengoDbContext db, Guid[] eventIds, Guid userId, CancellationToken ct) =>
        eventIds.Length == 0 ? [] :
        (await db.EventInterests.Where(row => row.UserId == userId && eventIds.Contains(row.EventId))
            .Select(row => row.EventId).ToListAsync(ct)).ToHashSet();

    public static async Task RemoveAsync(HappengoDbContext db, Guid eventId, Guid userId, CancellationToken ct)
    {
        var row = await db.EventInterests.SingleOrDefaultAsync(
            row => row.EventId == eventId && row.UserId == userId, ct);
        if (row is not null)
        {
            db.EventInterests.Remove(row);
        }
    }
}
