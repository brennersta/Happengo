using Happengo.Api.Events;
using Happengo.Api.Identity;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Comments;

public static class CommentAccess
{
    public static Task<int> CountAsync(HappengoDbContext db, CancellationToken ct) => db.Comments.CountAsync(ct);

    internal static IQueryable<Comment> VisibleTo(HappengoDbContext db, Guid? viewerId, Instant now)
    {
        var suspended = UserDirectory.SuspendedUserIds(db, now);
        return db.Comments.AsNoTracking().Where(row => row.AuthorUserId == viewerId
            || (row.HiddenAt == null && !suspended.Contains(row.AuthorUserId)));
    }

    public static Task<bool> IsVisibleAuthorAsync(HappengoDbContext db, Guid eventId, Guid authorId, Guid? viewerId, Instant now, CancellationToken ct) =>
        VisibleTo(db, viewerId, now).AnyAsync(row => row.EventId == eventId && row.AuthorUserId == authorId, ct);

    public static async Task<Guid?> FindReportableAuthorAsync(HappengoDbContext db, Guid commentId, Viewer viewer, Instant now, string? shareToken, CancellationToken ct)
    {
        var target = await VisibleTo(db, viewer.UserId, now).Where(row => row.Id == commentId)
            .Select(row => new { row.EventId, row.AuthorUserId }).SingleOrDefaultAsync(ct);
        if (target is null) return null;
        var context = await EventAccess.FindReadableAsync(db, target.EventId, viewer, now, shareToken, ct);
        return context is not null && (context.CommentsEnabled || (context.OwnerId != null && context.OwnerId == viewer.UserId))
            ? target.AuthorUserId
            : null;
    }

    public static Task<bool> ExistsAsync(HappengoDbContext db, Guid id, CancellationToken ct) =>
        db.Comments.AnyAsync(row => row.Id == id, ct);

    public static async Task<bool> HideAsync(HappengoDbContext db, Guid id, Instant now, string reason, bool automatic, CancellationToken ct)
    {
        var comment = await db.Comments.SingleOrDefaultAsync(row => row.Id == id, ct);
        if (comment is null || comment.HideSource == "moderator" || (automatic && comment.HiddenAt is not null)) return false;
        comment.HiddenAt ??= now;
        comment.HideSource = automatic ? "auto_reports" : "moderator";
        comment.HideReason = reason;
        return true;
    }

    public static async Task<bool> RestoreAsync(HappengoDbContext db, Guid id, CancellationToken ct)
    {
        var comment = await db.Comments.SingleOrDefaultAsync(row => row.Id == id && row.HiddenAt != null, ct);
        if (comment is null) return false;
        comment.HiddenAt = null;
        comment.HideSource = null;
        comment.HideReason = null;
        return true;
    }

    public static async Task<IReadOnlyList<CommentModerationSummary>> ModerationSummariesAsync(
        HappengoDbContext db, Guid[] ids, CancellationToken ct) =>
        await db.Comments.AsNoTracking().Where(row => ids.Contains(row.Id))
            .Select(row => new CommentModerationSummary(row.Id, row.EventId, row.AuthorUserId, row.Body, row.CreatedAt, row.HideSource))
            .ToListAsync(ct);
}

public sealed record CommentModerationSummary(Guid Id, Guid EventId, Guid AuthorId, string Body, Instant CreatedAt, string? HideSource);
