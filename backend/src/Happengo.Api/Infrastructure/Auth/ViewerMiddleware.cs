using Happengo.Api.Identity;
using Happengo.Api.Infrastructure.Persistence;
using NodaTime;

namespace Happengo.Api.Infrastructure.Auth;

internal sealed class ViewerMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(
        HttpContext context,
        HappengoDbContext db,
        ViewerContext viewer,
        IClock clock,
        IConfiguration configuration,
        ILogger<ViewerMiddleware> logger)
    {
        if (context.User.Identity?.IsAuthenticated == true)
        {
            var issuer = context.User.FindFirst("iss")?.Value;
            var subject = context.User.FindFirst("sub")?.Value;
            if (!string.IsNullOrWhiteSpace(issuer) && !string.IsNullOrWhiteSpace(subject))
            {
                var user = await UserDirectory.GetOrCreateAsync(
                    db,
                    issuer,
                    subject,
                    context.User.FindFirst("email")?.Value,
                    context.User.FindFirst("name")?.Value,
                    (configuration.GetSection("Moderation:ModeratorUserIds").Get<string[]>() ?? [])
                        .Where(value => !string.IsNullOrWhiteSpace(value))
                        .Select(value => value.Trim())
                        .ToHashSet(StringComparer.Ordinal),
                    clock.GetCurrentInstant(),
                    logger,
                    context.RequestAborted);
                viewer.SignIn(user.Id);
                var method = context.Request.Method;
                if (user.IsSuspended && !user.IsModerator
                    && !HttpMethods.IsGet(method) && !HttpMethods.IsHead(method) && !HttpMethods.IsOptions(method)
                    && !context.Request.Path.StartsWithSegments("/v1/moderation")
                    && !HttpMethods.IsDelete(method)
                    && !(HttpMethods.IsPut(method) && context.Request.Path.StartsWithSegments("/v1/me", out var remaining) && remaining.HasValue))
                {
                    await Problems.AccountSuspended(user.SuspendedUntil?.ToDateTimeOffset()).ExecuteAsync(context);
                    return;
                }
            }
        }

        await next(context);
    }
}
