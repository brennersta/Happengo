using Happengo.Api.Events;
using Happengo.Api.Friends;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Happengo.Api.Media;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Identity.Profile;

public sealed record PublicProfileResponse(Guid Id, string? DisplayName, string? AvatarUrl, string? AvatarLargeUrl,
    VerificationBadge? Verification, string? Bio, string? Category, string? WebsiteUrl, string[]? Links,
    string? PublicAddress, IReadOnlyList<EventResponse> UpcomingEvents, bool IsSelf, bool CanModerate);

internal static class PublicProfileRoutes
{
    internal static void Map(RouteGroupBuilder group)
    {
        group.MapGet("/users/{id:guid}", Get)
            .AllowAnonymous().RequireRateLimiting(RateLimitPolicies.MapReads)
            .WithName("GetPublicUserProfile").WithTags("Profile").Produces<PublicProfileResponse>().ProducesProblem(404);
    }

    private static async Task<Results<Ok<PublicProfileResponse>, ProblemHttpResult>> Get(Guid id, HttpContext http,
        ViewerContext context, HappengoDbContext db, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        var now = clock.GetCurrentInstant();
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(row => row.Id == id, ct);
        if (user is null) return Problems.NotFoundProfile();
        var viewer = context.Viewer;
        var sameUser = viewer.UserId == id;
        var moderator = viewer.UserId is { } viewerId && await UserDirectory.IsModeratorAsync(db, viewerId, ct);
        var badge = ProfileInfo.Badge(user);
        if (!sameUser && !moderator)
        {
            if (AvatarAccess.IsSuspended(user, now)) return Problems.NotFoundProfile();
            if (badge is null)
            {
                if (viewer.UserId is not { } signedIn) return Problems.NotFoundProfile();
                if (!await FriendAccess.FriendIdsOf(db, signedIn).ContainsAsync(id, ct)
                    && !await EventAccess.HasReadableHostedEventAsync(db, id, viewer, now, ct))
                    return Problems.NotFoundProfile();
            }
        }

        http.Response.Headers.CacheControl = "private, max-age=60";
        http.Response.Headers.Vary = "Authorization";
        var photos = await Task.WhenAll(
            AvatarAccess.SignAsync(user.AvatarThumbBlobName, now, storage, loggerFactory.CreateLogger("Happengo.Api.Identity"), ct),
            AvatarAccess.SignAsync(user.AvatarBlobName, now, storage, loggerFactory.CreateLogger("Happengo.Api.Identity"), ct));
        var events = await EventAccess.UpcomingHostedEventsAsync(db, id, viewer, now, storage, loggerFactory, ct);
        return TypedResults.Ok(new PublicProfileResponse(id, user.DisplayName, photos[0], photos[1], badge,
            badge is null ? null : user.Bio, badge is null ? null : user.Category, badge is null ? null : user.WebsiteUrl,
            ProfileInfo.Links(user), badge is null ? null : user.PublicAddress, events, sameUser, moderator));
    }
}
