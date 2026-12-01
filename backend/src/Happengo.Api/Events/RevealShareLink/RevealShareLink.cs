using Happengo.Api.Events.RotateShareLink;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events.RevealShareLink;

internal static class RevealShareLink
{
    public static void Map(RouteGroupBuilder group) =>
        group.MapGet("/events/{eventId:guid}/share-link", Handle)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName("RevealEventShareLink")
            .WithTags("Events")
            .WithSummary("Reveal the current share link for an owned unlisted event.")
            .WithDescription("Owner only. Issues a token once if the event has no recoverable token.")
            .Produces<RotateShareLinkResponse>()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);

    private static async Task<Results<Ok<RotateShareLinkResponse>, ProblemHttpResult>> Handle(
        Guid eventId, HappengoDbContext db, ViewerContext viewerContext, IClock clock,
        HttpContext http, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (viewerContext.Viewer.UserId is not Guid ownerId)
        {
            return Problems.Unauthorized("A valid user identity is required to reveal an event share link.");
        }

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await EventAccess.LockForUpdateAsync(db, eventId, ct);
        var item = await db.Events.SingleOrDefaultAsync(row =>
            row.Id == eventId && row.OwnerId == ownerId && row.Visibility == EventVisibility.Unlisted, ct);
        if (item is null)
        {
            return Problems.NotFoundEvent();
        }

        var token = item.OwnerShareToken;
        if (token is null)
        {
            token = ShareToken.Issue(item, clock.GetCurrentInstant());
            await db.SaveChangesAsync(ct);
        }

        await transaction.CommitAsync(ct);
        return TypedResults.Ok(new RotateShareLinkResponse(item.Id, token));
    }
}
