using Happengo.Api.Admin;
using Happengo.Api.Media;
using System.Text.Json;
using NodaTime;
using Happengo.Api.Infrastructure;
using Happengo.Api.Infrastructure.Auth;
using Happengo.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Happengo.Api.Identity.Profile;

internal static class ProfileRoutes
{
    public static RouteGroupBuilder Map(RouteGroupBuilder group)
    {
        group.MapGet("/me", GetMe)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Auth)
            .WithName("GetCurrentUser")
            .WithTags("Profile")
            .WithSummary("Get the signed-in user's profile.")
            .Produces<ProfileResponse>()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPut("/me/display-name", UpdateDisplayName)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName("UpdateCurrentUserDisplayName")
            .WithTags("Profile")
            .WithSummary("Set the signed-in user's display name.")
            .Produces<ProfileResponse>()
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPut("/me/attendance-sharing", UpdateAttendanceSharing)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName("UpdateCurrentUserAttendanceSharing")
            .WithTags("Profile")
            .WithSummary("Set whether the signed-in user's friends can see their event attendance.")
            .Produces<ProfileResponse>()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPut("/me/profile-info", UpdateProfileInfo)
            .AllowAnonymous()
            .RequireRateLimiting(RateLimitPolicies.Writes)
            .WithName("UpdateCurrentUserProfileInfo")
            .WithTags("Profile")
            .Produces<ProfileResponse>()
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        return group;
    }

    private static async Task<Results<Ok<ProfileResponse>, ProblemHttpResult>> GetMe(
        HappengoDbContext db,
        ViewerContext viewerContext,
        HttpContext http, IConfiguration configuration,
        IClock clock,
        IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
    {
        if (viewerContext.Viewer.UserId is not Guid userId)
        {
            return Problems.Unauthorized("A valid user identity is required to read the profile.");
        }

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(row => row.Id == userId, cancellationToken);
        return user is null ? Problems.NotFoundProfile() : TypedResults.Ok(await ToProfileAsync(user, clock.GetCurrentInstant(), storage, loggerFactory, cancellationToken, ImportAdminAccess.IsAdmin(http.User, configuration)));
    }

    private static async Task<Results<Ok<ProfileResponse>, ProblemHttpResult>> UpdateDisplayName(
        UpdateDisplayNameRequest request,
        HappengoDbContext db,
        ViewerContext viewerContext,
        HttpContext http, IConfiguration configuration,
        IClock clock,
        IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
    {
        if (viewerContext.Viewer.UserId is not Guid userId)
        {
            return Problems.Unauthorized("A valid user identity is required to update the profile.");
        }

        var displayName = request.DisplayName?.Trim();
        if (string.IsNullOrEmpty(displayName) || displayName.Length > 40)
        {
            return Problems.InvalidProfile("Display name must contain between 1 and 40 characters after trimming.");
        }

        var user = await db.Users.FirstOrDefaultAsync(row => row.Id == userId, cancellationToken);
        if (user is null)
        {
            return Problems.NotFoundProfile();
        }

        user.DisplayName = displayName;
        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.Ok(await ToProfileAsync(user, clock.GetCurrentInstant(), storage, loggerFactory, cancellationToken, ImportAdminAccess.IsAdmin(http.User, configuration)));
    }

    private static async Task<Results<Ok<ProfileResponse>, ProblemHttpResult>> UpdateAttendanceSharing(
        UpdateAttendanceSharingRequest request,
        HappengoDbContext db,
        ViewerContext viewerContext,
        HttpContext http, IConfiguration configuration,
        IClock clock,
        IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
    {
        if (viewerContext.Viewer.UserId is not Guid userId)
        {
            return Problems.Unauthorized("A valid user identity is required to update attendance sharing.");
        }

        var user = await db.Users.FirstOrDefaultAsync(row => row.Id == userId, cancellationToken);
        if (user is null)
        {
            return Problems.NotFoundProfile();
        }

        user.ShareAttendanceWithFriends = request.ShareAttendanceWithFriends;
        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.Ok(await ToProfileAsync(user, clock.GetCurrentInstant(), storage, loggerFactory, cancellationToken, ImportAdminAccess.IsAdmin(http.User, configuration)));
    }

    private static async Task<Results<Ok<ProfileResponse>, ProblemHttpResult>> UpdateProfileInfo(
        ProfileInfoRequest request, HappengoDbContext db, ViewerContext viewerContext, HttpContext http, IConfiguration configuration, IClock clock, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct)
    {
        if (viewerContext.Viewer.UserId is not Guid userId) return Problems.Unauthorized("Sign in to update the profile.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM users WHERE id = {userId} FOR UPDATE", ct);
        var user = await db.Users.FirstOrDefaultAsync(row => row.Id == userId, ct);
        if (user is null) return Problems.NotFoundProfile();
        if (user.VerificationType is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status409Conflict, title: "Profile verification required",
                type: "https://happengo.app/problems/not-verified",
                extensions: new Dictionary<string, object?> { ["code"] = "not_verified" });
        }
        if (!ProfileInfo.TryNormalize(request, out var info)) return Problems.InvalidProfile("Profile information is invalid.");

        user.Bio = info.Bio;
        user.Category = info.Category;
        user.WebsiteUrl = info.WebsiteUrl;
        user.LinksJson = info.Links is null ? null : JsonSerializer.Serialize(info.Links);
        user.PublicAddress = info.PublicAddress;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return TypedResults.Ok(await ToProfileAsync(user, clock.GetCurrentInstant(), storage, loggerFactory, ct, ImportAdminAccess.IsAdmin(http.User, configuration)));
    }

    private static async Task<ProfileResponse> ToProfileAsync(User user, Instant now, IEventPhotoStorage storage, ILoggerFactory loggerFactory, CancellationToken ct, bool isImportAdmin)
    {
        var badge = ProfileInfo.Badge(user);
        return new(user.Id, user.DisplayName, user.ShareAttendanceWithFriends, user.IsModerator,
            user.SuspendedAt is not null && (user.SuspendedUntil is null || user.SuspendedUntil > now),
            user.SuspendedUntil?.ToDateTimeOffset(), badge,
            AvatarUrl: await AvatarAccess.SignAsync(user.AvatarThumbBlobName, now, storage, loggerFactory.CreateLogger("Happengo.Api.Identity"), ct),
            Bio: badge is null ? null : user.Bio,
            Category: badge is null ? null : user.Category,
            WebsiteUrl: badge is null ? null : user.WebsiteUrl,
            Links: ProfileInfo.Links(user),
            PublicAddress: badge is null ? null : user.PublicAddress, IsImportAdmin: isImportAdmin);
    }
}
