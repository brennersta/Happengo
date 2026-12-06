using Happengo.Api.Attendance;
using Happengo.Api.Identity;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NodaTime;

namespace Happengo.Api.Events.Reactions;

public sealed record SetEventReactionRequest(string Reaction);
public sealed record EventReactionsResponse(string? Selected, int LovedIt, int Fun, int WouldGoAgain);

internal sealed class EventReaction
{
    public Guid EventId { get; set; }
    public Guid UserId { get; set; }
    public required string Reaction { get; set; }
}

internal sealed class EventReactionConfiguration : IEntityTypeConfiguration<EventReaction>
{
    public void Configure(EntityTypeBuilder<EventReaction> builder)
    {
        builder.ToTable("event_reactions", table => table.HasCheckConstraint(
            "ck_event_reactions_kind", "reaction IN ('lovedIt', 'fun', 'wouldGoAgain')"));
        builder.HasKey(row => new { row.EventId, row.UserId });
        builder.Property(row => row.Reaction).HasMaxLength(16);
        builder.HasOne<Event>().WithMany().HasForeignKey(row => row.EventId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<User>().WithMany().HasForeignKey(row => row.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal static class EventReactions
{
    public static void Map(RouteGroupBuilder v1)
    {
        var route = v1.MapGroup("/events/{eventId:guid}/reactions").WithTags("Events")
            .ProducesProblem(401).ProducesProblem(404);
        route.MapGet("", Get).WithName("GetEventReactions").Produces<EventReactionsResponse>()
            .RequireRateLimiting(RateLimitPolicies.MapReads);
        route.MapPut("", Set).WithName("SetEventReaction").Produces<EventReactionsResponse>()
            .ProducesProblem(400).ProducesProblem(403).RequireRateLimiting(RateLimitPolicies.Writes);
    }

    private static async Task<IResult> Get(Guid eventId, string? shareToken, HttpContext http, ViewerContext viewer,
        HappengoDbContext db, IClock clock, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("Sign in to see event reactions.");
        if (!await CanReact(db, eventId, userId, viewer.Viewer, shareToken, clock.GetCurrentInstant(), ct))
            return Problems.NotFoundEvent();
        return TypedResults.Ok(await ReadAsync(db, eventId, userId, ct));
    }

    private static async Task<IResult> Set(Guid eventId, string? shareToken, SetEventReactionRequest request,
        ViewerContext viewer, HappengoDbContext db, IClock clock, CancellationToken ct)
    {
        if (viewer.Viewer.UserId is not Guid userId) return Problems.Unauthorized("Sign in to react to an event.");
        if (request.Reaction is not ("lovedIt" or "fun" or "wouldGoAgain"))
            return Problems.InvalidEvent("Choose a supported event reaction.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await EventAccess.LockForUpdateAsync(db, eventId, ct);
        if (!await CanReact(db, eventId, userId, viewer.Viewer, shareToken, clock.GetCurrentInstant(), ct))
            return Problems.NotFoundEvent();

        var reactions = db.Set<EventReaction>();
        var current = await reactions.FindAsync([eventId, userId], ct);
        if (current is null)
            reactions.Add(new EventReaction { EventId = eventId, UserId = userId, Reaction = request.Reaction });
        else
            current.Reaction = request.Reaction;
        await db.SaveChangesAsync(ct);
        var result = await ReadAsync(db, eventId, userId, ct);
        await tx.CommitAsync(ct);
        return TypedResults.Ok(result);
    }

    private static async Task<bool> CanReact(HappengoDbContext db, Guid eventId, Guid userId, Viewer viewer,
        string? shareToken, Instant now, CancellationToken ct)
    {
        var context = await EventAccess.FindReadableAsync(db, eventId, viewer, now, shareToken, ct);
        return context is { CancelledAt: null } && context.EndAt <= now
            && await AttendanceAccess.IsAttendingAsync(db, eventId, userId, ct);
    }

    private static async Task<EventReactionsResponse> ReadAsync(HappengoDbContext db, Guid eventId, Guid userId, CancellationToken ct)
    {
        var rows = await db.Set<EventReaction>().AsNoTracking().Where(row => row.EventId == eventId)
            .GroupBy(row => row.Reaction)
            .Select(group => new { Reaction = group.Key, Count = group.Count(), Selected = group.Any(row => row.UserId == userId) })
            .ToListAsync(ct);
        var counts = rows.ToDictionary(row => row.Reaction, row => row.Count);
        return new EventReactionsResponse(rows.Find(row => row.Selected)?.Reaction,
            counts.GetValueOrDefault("lovedIt"), counts.GetValueOrDefault("fun"), counts.GetValueOrDefault("wouldGoAgain"));
    }
}
