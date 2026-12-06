using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Happengo.Api.Identity.Profile;
using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Identity;

public sealed record UserName(Guid Id, string? DisplayName);


public sealed record AuthenticatedUser(Guid Id, bool IsModerator, bool IsSuspended, Instant? SuspendedUntil);

public sealed record SuspendedUserResponse(Guid UserId, string? DisplayName, DateTimeOffset SuspendedAt, DateTimeOffset? SuspendedUntil, string? Reason);

public sealed record ModerationSubject(Guid UserId, string? DisplayName, bool IsSuspended, DateTimeOffset? SuspendedUntil, bool IsModerator,
    VerificationBadge? Verification = null, string? Bio = null, string[]? Links = null, string? AvatarUrl = null, int? ReportedDeletionCount = null);

public enum SuspensionResult { Missing, Conflict, Changed }

public sealed record UserStats(int Total, int New7d, int New30d, int SuspendedNow, int Moderators);
public sealed record UserActivityStats(int Last5m, int Last15m, int Last24h, int Last7d);

public static class UserDirectory
{
    public static void ConfigureCascadeUserReference<TEntity>(EntityTypeBuilder<TEntity> builder,
        Expression<Func<TEntity, object?>> foreignKey) where TEntity : class =>
        builder.HasOne<User>().WithMany().HasForeignKey(foreignKey).OnDelete(DeleteBehavior.Cascade);

    public static async Task<(int TotalCount, DirectoryUser[] Items)> ModeratorDirectoryAsync(
        HappengoDbContext db, string query, int offset, int pageSize, Instant now, CancellationToken ct)
    {
        var users = db.Users.AsNoTracking();
        if (query.Length > 0)
        {
            var escaped = query.Replace("!", "!!").Replace("%", "!%").Replace("_", "!_");
            users = users.Where(user => user.DisplayName != null && EF.Functions.ILike(user.DisplayName, $"%{escaped}%", "!"));
        }
        var total = await users.CountAsync(ct);
        var items = await users.OrderBy(user => user.DisplayName == null).ThenBy(user => user.DisplayName).ThenBy(user => user.Id)
            .Skip(offset).Take(pageSize)
            .Select(user => new DirectoryUser(user.Id, user.DisplayName, user.CreatedAt.ToDateTimeOffset(),
                user.SuspendedAt != null && (user.SuspendedUntil == null || user.SuspendedUntil > now), user.IsModerator))
            .ToArrayAsync(ct);
        return (total, items);
    }

    public static async Task<(UserStats Users, UserActivityStats Activity)> StatsAsync(HappengoDbContext db, Instant now, CancellationToken ct)
    {
        var week = now - Duration.FromDays(7);
        var month = now - Duration.FromDays(30);
        var day = now - Duration.FromDays(1);
        var quarter = now - Duration.FromMinutes(15);
        var recent = now - Duration.FromMinutes(5);
        var result = await db.Users.GroupBy(_ => 1).Select(users => new
        {
            Users = new UserStats(users.Count(), users.Count(row => row.CreatedAt >= week), users.Count(row => row.CreatedAt >= month),
                users.Count(row => row.SuspendedAt != null && (row.SuspendedUntil == null || row.SuspendedUntil > now)),
                users.Count(row => row.IsModerator)),
            Activity = new UserActivityStats(users.Count(row => row.LastSeenAt >= recent), users.Count(row => row.LastSeenAt >= quarter),
                users.Count(row => row.LastSeenAt >= day), users.Count(row => row.LastSeenAt >= week)),
        }).SingleOrDefaultAsync(ct);
        return (result?.Users ?? new UserStats(0, 0, 0, 0, 0), result?.Activity ?? new UserActivityStats(0, 0, 0, 0));
    }

    public static Task<bool> IsModeratorAsync(HappengoDbContext db, Guid userId, CancellationToken cancellationToken) =>
        db.Users.AsNoTracking().AnyAsync(user => user.Id == userId && user.IsModerator, cancellationToken);

    internal static IQueryable<User> CurrentlySuspended(HappengoDbContext db, Instant now) =>
        db.Users.Where(user => user.SuspendedAt != null && (user.SuspendedUntil == null || user.SuspendedUntil > now));

    public static IQueryable<Guid> SuspendedUserIds(HappengoDbContext db, Instant now) =>
        CurrentlySuspended(db, now).Select(user => user.Id);

    public static Task<bool> IsSuspendedForWritesAsync(HappengoDbContext db, Guid id, Instant now, CancellationToken ct) =>
        CurrentlySuspended(db, now).AnyAsync(user => user.Id == id && !user.IsModerator, ct);

    public static async Task<AuthenticatedUser> GetOrCreateAsync(
        HappengoDbContext db,
        string issuer,
        string subject,
        string? email,
        string? displayName,
        IReadOnlySet<string> moderatorUserIds,
        Instant now,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        var existing = await db.Users
            .Where(user => user.Issuer == issuer && user.Subject == subject)
            .Select(user => new { user.Id, user.IsModerator, user.LastSeenAt, user.SuspendedAt, user.SuspendedUntil })
            .FirstOrDefaultAsync(cancellationToken);

        if (existing is not null)
        {
            var isModerator = moderatorUserIds.Contains(subject);
            if (existing.IsModerator != isModerator)
            {
                await db.Users.Where(user => user.Id == existing.Id)
                    .ExecuteUpdateAsync(update => update.SetProperty(user => user.IsModerator, isModerator), cancellationToken);
            }
            var cutoff = now - Duration.FromMinutes(5);
            if (existing.LastSeenAt is null || existing.LastSeenAt < cutoff)
            {
                try
                {
                    await db.Users.Where(user => user.Id == existing.Id
                            && (user.LastSeenAt == null || user.LastSeenAt < cutoff))
                        .ExecuteUpdateAsync(update => update.SetProperty(user => user.LastSeenAt, now), cancellationToken);
                }
                catch (Exception exception) when (exception is not OperationCanceledException)
                {
                    logger.LogWarning(exception, "Could not update authenticated activity.");
                }
            }

            var suspended = existing.SuspendedAt != null && (existing.SuspendedUntil == null || existing.SuspendedUntil > now);
            return new AuthenticatedUser(existing.Id, isModerator, suspended, existing.SuspendedUntil);
        }

        var user = new User
        {
            Id = Guid.CreateVersion7(),
            Issuer = issuer,
            Subject = subject,
            Email = Fit(email, 320),
            DisplayName = Fit(displayName, 200),
            IsModerator = moderatorUserIds.Contains(subject),
            CreatedAt = now,
            LastSeenAt = now,
        };

        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return new AuthenticatedUser(user.Id, user.IsModerator, false, null);
        }
        catch (DbUpdateException)
        {
            db.Entry(user).State = EntityState.Detached;
            var raced = await db.Users
                .Where(row => row.Issuer == issuer && row.Subject == subject)
                .Select(row => new { row.Id, row.SuspendedAt, row.SuspendedUntil })
                .SingleAsync(cancellationToken);
            var isModerator = moderatorUserIds.Contains(subject);
            await db.Users.Where(row => row.Id == raced.Id)
                .ExecuteUpdateAsync(update => update.SetProperty(row => row.IsModerator, isModerator), cancellationToken);
            var suspended = raced.SuspendedAt != null && (raced.SuspendedUntil == null || raced.SuspendedUntil > now);
            return new AuthenticatedUser(raced.Id, isModerator, suspended, raced.SuspendedUntil);
        }
    }

    public static async Task<IReadOnlyList<ModerationSubject>> ModerationSubjectsAsync(HappengoDbContext db, Guid[] ids, Instant now, CancellationToken ct)
    {
        var users = await db.Users.AsNoTracking().Where(user => ids.Contains(user.Id)).ToListAsync(ct);
        return users.Select(user => new ModerationSubject(user.Id, user.DisplayName, AvatarAccess.IsSuspended(user, now),
            user.SuspendedUntil?.ToDateTimeOffset(), user.IsModerator, ProfileInfo.Badge(user),
            user.VerificationType is null ? null : user.Bio, ProfileInfo.Links(user))).ToArray();
    }

    public static Task<int> PendingVerificationRequestsAsync(HappengoDbContext db, CancellationToken ct) =>
        db.Set<VerificationRequests.VerificationRequest>().CountAsync(row => row.Status == "pending", ct);

    public static Task<bool> ExistsAsync(HappengoDbContext db, Guid id, CancellationToken ct) =>
        db.Users.AnyAsync(user => user.Id == id, ct);

    public static async Task<IReadOnlyList<SuspendedUserResponse>> SuspendedUsersAsync(HappengoDbContext db, Instant now, CancellationToken ct)
    {
        var users = await CurrentlySuspended(db, now).AsNoTracking().OrderByDescending(user => user.SuspendedAt)
            .Select(user => new { user.Id, user.DisplayName, user.SuspendedAt, user.SuspendedUntil, user.SuspensionReason })
            .ToListAsync(ct);
        return users.Select(user => new SuspendedUserResponse(user.Id, user.DisplayName, user.SuspendedAt!.Value.ToDateTimeOffset(),
            user.SuspendedUntil?.ToDateTimeOffset(), user.SuspensionReason)).ToArray();
    }

    public static async Task<SuspensionResult> ChangeSuspensionAsync(HappengoDbContext db, Guid id, Guid actor, Instant now,
        bool suspend, Instant? until, string reason, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM users WHERE id = {id} FOR UPDATE", ct);
        var user = await db.Users.SingleOrDefaultAsync(row => row.Id == id, ct);
        if (user is null) return SuspensionResult.Missing;
        var active = user.SuspendedAt is not null && (user.SuspendedUntil is null || user.SuspendedUntil > now);
        if (active == suspend || (suspend && (id == actor || user.IsModerator))) return SuspensionResult.Conflict;

        user.SuspendedAt = suspend ? now : null;
        user.SuspendedUntil = suspend ? until : null;
        user.SuspensionReason = suspend ? reason : null;
        return SuspensionResult.Changed;
    }

    public static async Task<IReadOnlyList<UserName>> DisplayNamesAsync(
        HappengoDbContext db,
        IReadOnlyCollection<Guid> userIds,
        CancellationToken cancellationToken)
    {
        if (userIds.Count == 0)
        {
            return [];
        }

        return await db.Users.AsNoTracking()
            .Where(user => userIds.Contains(user.Id))
            .Select(user => new UserName(user.Id, user.DisplayName))
            .ToListAsync(cancellationToken);
    }

    public static Task<string?> DisplayNameAsync(
        HappengoDbContext db,
        Guid userId,
        CancellationToken cancellationToken) =>
        db.Users.AsNoTracking()
            .Where(user => user.Id == userId)
            .Select(user => user.DisplayName)
            .FirstAsync(cancellationToken);

    private static string? Fit(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var trimmed = value.Trim();
        return trimmed.Length <= max ? trimmed : trimmed[..max];
    }
}

public sealed record DirectoryUser(Guid Id, string? DisplayName, DateTimeOffset CreatedAt, bool IsSuspended, bool IsModerator);
