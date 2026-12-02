using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Media;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Identity.Profile;

public sealed record ProfileIdentity(Guid Id, string? DisplayName, VerificationBadge? Verification, string? AvatarUrl);

public static class AvatarAccess
{
    internal static bool IsSuspended(User user, Instant now) =>
        user.SuspendedAt is not null && (user.SuspendedUntil is null || user.SuspendedUntil > now);

    internal static async Task<string?> SignAsync(string? blob, Instant now, IEventPhotoStorage storage, ILogger logger, CancellationToken ct)
    {
        if (blob is null) return null;
        try
        {
            return (await storage.CreateReadUrlAsync(blob, EventPhotoAccess.SlotExpiry(now), ct)).AbsoluteUri;
        }
        catch (Exception exception) when (exception is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            logger.LogWarning(exception, "Could not sign an avatar URL.");
            return null;
        }
    }

    public static async Task<Dictionary<Guid, ProfileIdentity>> ForUsersAsync(HappengoDbContext db, Guid[] ids, Guid? viewer,
        Instant now, IEventPhotoStorage storage, ILogger logger, CancellationToken ct, bool includeAvatars = true, bool verifiedAvatarsOnly = false)
    {
        if (ids.Length == 0) return [];
        var people = await db.Users.AsNoTracking().Where(row => ids.Contains(row.Id))
            .Select(row => new
            {
                row.Id,
                row.DisplayName,
                row.VerificationType,
                row.VerificationLabel,
                row.SuspendedAt,
                row.SuspendedUntil,
                Thumb = includeAvatars && (!verifiedAvatarsOnly || row.VerificationType != null) ? row.AvatarThumbBlobName : null,
            }).ToArrayAsync(ct);
        var moderator = viewer is { } id && people.Any(row => row.SuspendedAt is not null && row.Id != id)
            && await UserDirectory.IsModeratorAsync(db, id, ct);
        var identities = await Task.WhenAll(people.Select(async row =>
        {
            var visible = row.Id == viewer || moderator || row.SuspendedAt is null || row.SuspendedUntil <= now;
            var badge = visible && row.VerificationType is { } type && row.VerificationLabel is { } label
                ? new VerificationBadge(type, label) : null;
            var avatar = visible ? await SignAsync(row.Thumb, now, storage, logger, ct) : null;
            return new ProfileIdentity(row.Id, row.DisplayName, badge, avatar);
        }));
        return identities.ToDictionary(row => row.Id);
    }
}
