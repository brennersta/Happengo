using Happengo.Api.Identity.Profile;
using Happengo.Api.Media;
using Happengo.Api.Attendance;
using Happengo.Api.Events;
using Happengo.Api.Identity;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Moderation;
using Happengo.Api.Reports;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Comments;

public sealed record CreateCommentRequest(string? Body);
public sealed record CommentResponse(Guid Id, Guid EventId, Guid AuthorUserId, string? AuthorDisplayName,
    string? AuthorPhotoUrl, string Body, DateTimeOffset CreatedAt, CommentPhase Phase, bool CanDelete, ModerationState ModerationState,
    VerificationBadge? AuthorVerification = null);
public sealed record CommentPage(IReadOnlyList<CommentResponse> Items, string? NextCursor);

internal static class CommentRoutes
{
    internal static void Map(RouteGroupBuilder v1)
    {
        var group = v1.MapGroup("/events/{eventId:guid}/comments").AllowAnonymous().WithTags("Comments");
        group.MapGet("", List).WithName("ListEventComments").Produces<CommentPage>()
            .ProducesProblem(400).ProducesProblem(404);
        group.MapPost("", Create).WithName("CreateEventComment").RequireRateLimiting(RateLimitPolicies.Writes)
            .Produces<CommentResponse>(201).ProducesProblem(400).ProducesProblem(401)
            .ProducesProblem(403).ProducesProblem(404).ProducesProblem(409);
        group.MapDelete("{commentId:guid}", Delete).WithName("DeleteEventComment")
            .RequireRateLimiting(RateLimitPolicies.Writes).Produces(204)
            .ProducesProblem(401).ProducesProblem(403).ProducesProblem(404);
    }

    private static async Task<IResult> List(Guid eventId, string? shareToken, string? cursor, int? limit,
        HappengoDbContext db, ViewerContext viewerContext, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        var viewer = viewerContext.Viewer;
        var context = await EventAccess.FindReadableAsync(db, eventId, viewer, clock.GetCurrentInstant(), shareToken, ct);
        if (context is null) return Problems.NotFoundEvent();

        if (!context.CommentsEnabled && (context.OwnerId == null || viewer.UserId != context.OwnerId)) return TypedResults.Ok(new CommentPage([], null));

        var size = limit ?? 20;
        if (size is < 1 or > 50) return Problems.InvalidComment("The page size must be from 1 to 50.");
        var query = CommentAccess.VisibleTo(db, viewer.UserId, clock.GetCurrentInstant()).Where(row => row.EventId == eventId);
        if (cursor is not null)
        {
            if (!TryCursor(cursor, out var time, out var id)) return Problems.InvalidComment("The page cursor is invalid.");
            query = query.Where(row => EF.Functions.LessThan(ValueTuple.Create(row.CreatedAt, row.Id), ValueTuple.Create(time, id)));
        }

        // Newest first for live events, with the id breaking ties across page boundaries.
        var rows = await query.OrderByDescending(row => row.CreatedAt).ThenByDescending(row => row.Id)
            .Take(size + 1).ToListAsync(ct);
        var visible = rows.Take(size).ToArray();
        var byId = await AvatarAccess.ForUsersAsync(db, visible.Select(row => row.AuthorUserId).Distinct().ToArray(),
            viewer.UserId, clock.GetCurrentInstant(), storage, loggerFactory.CreateLogger("Happengo.Api.Identity"), ct);
        var items = visible.Select(row => Map(row, byId.GetValueOrDefault(row.AuthorUserId), viewer.UserId, context.OwnerId)).ToArray();
        return TypedResults.Ok(new CommentPage(items, rows.Count > size ? Cursor(visible[^1]) : null));
    }

    private static async Task<IResult> Create(Guid eventId, string? shareToken, CreateCommentRequest request,
        HappengoDbContext db, ViewerContext viewerContext, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        var viewer = viewerContext.Viewer;
        if (viewer.UserId is not Guid userId) return Problems.Unauthorized("Sign in to comment.");
        var now = clock.GetCurrentInstant();
        var context = await EventAccess.FindReadableAsync(db, eventId, viewer, now, shareToken, ct);
        if (context is null) return Problems.NotFoundEvent();
        if (!context.CommentsEnabled) return Problems.ContentDisabled("comments");
        if (context.CancelledAt is not null) return Problems.EventConflict("Comments are closed on cancelled events.");
        if (context.OwnerId != userId &&
            await AttendanceAccess.GetStatusAsync(db, eventId, userId, ct) != AttendanceStatus.Attending)
        {
            return Problems.Forbidden("Only participants can post comments.");
        }

        var body = request.Body?.Trim();
        if (string.IsNullOrEmpty(body) || body.Length > 1000)
        {
            return Problems.InvalidComment("A comment must contain from 1 to 1000 characters.");
        }

        var row = new Comment
        {
            Id = Guid.CreateVersion7(),
            EventId = eventId,
            AuthorUserId = userId,
            Body = body,
            CreatedAt = now,
            Phase = CommentTiming.At(now, context.StartAt, context.EndAt),
        };
        db.Comments.Add(row);
        await db.SaveChangesAsync(ct);
        var author = (await AvatarAccess.ForUsersAsync(db, [userId], userId, now, storage, loggerFactory.CreateLogger("Happengo.Api.Identity"), ct)).GetValueOrDefault(userId);
        return TypedResults.Created((string?)null, Map(row, author, userId, context.OwnerId));
    }

    private static async Task<IResult> Delete(Guid eventId, Guid commentId, string? shareToken,
        HappengoDbContext db, ViewerContext viewerContext, IClock clock, CancellationToken ct)
    {
        var viewer = viewerContext.Viewer;
        if (viewer.UserId is not Guid userId) return Problems.Unauthorized("Sign in to delete a comment.");
        var now = clock.GetCurrentInstant();
        var context = await EventAccess.FindReadableAsync(db, eventId, viewer, now, shareToken, ct);
        if (context is null) return Problems.NotFoundEvent();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await ReportAccess.LockTargetAsync(db, ReportTargetType.Comment, commentId, ct);
        var row = await db.Comments.SingleOrDefaultAsync(comment => comment.EventId == eventId && comment.Id == commentId, ct);
        if (row is null)
        {
            return TypedResults.Problem(statusCode: 404, title: "Not found", detail: "No comment exists for this request.", type: ProblemTypes.NotFound);
        }
        if (row.AuthorUserId != userId && context.OwnerId != userId)
        {
            return Problems.Forbidden("Only the comment author or event owner can delete this comment.");
        }
        if (await ReportAccess.ResolveAsync(db, ReportTargetType.Comment, commentId, userId, "actioned", now, ct) > 0)
        {
            var actor = row.AuthorUserId == userId ? "author" : "host";
            var excerpt = string.Concat(row.Body.EnumerateRunes().Take(400).Select(rune => rune.ToString()));
            ModerationAudit.Record(db, userId, "comment", commentId, "delete_reported_comment",
                $"Deleted by {actor}: {excerpt}", now);
        }
        db.Comments.Remove(row);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return TypedResults.NoContent();
    }

    private static CommentResponse Map(Comment row, ProfileIdentity? author, Guid? viewerId, Guid? ownerId) =>
        new(row.Id, row.EventId, row.AuthorUserId, author?.DisplayName, author?.AvatarUrl, row.Body,
            row.CreatedAt.ToDateTimeOffset(), row.Phase, viewerId == row.AuthorUserId || viewerId == ownerId,
            viewerId == row.AuthorUserId && row.HiddenAt is not null
                ? row.HideSource == "auto_reports" ? ModerationState.UnderReview : ModerationState.Hidden
                : ModerationState.None, author?.Verification);

    private static string Cursor(Comment row)
    {
        Span<byte> bytes = stackalloc byte[24];
        System.Buffers.Binary.BinaryPrimitives.WriteInt64BigEndian(bytes, row.CreatedAt.ToUnixTimeTicks());
        row.Id.TryWriteBytes(bytes[8..]);
        return WebEncoders.Base64UrlEncode(bytes);
    }

    private static bool TryCursor(string value, out Instant time, out Guid id)
    {
        time = default;
        id = default;
        if (value.Length != 32) return false;
        try
        {
            var bytes = WebEncoders.Base64UrlDecode(value);
            time = Instant.FromUnixTimeTicks(System.Buffers.Binary.BinaryPrimitives.ReadInt64BigEndian(bytes));
            id = new Guid(bytes.AsSpan(8));
            return true;
        }
        catch (Exception exception) when (exception is FormatException or ArgumentOutOfRangeException or OverflowException)
        {
            return false;
        }
    }
}
