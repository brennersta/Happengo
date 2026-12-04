using Happengo.Api.Identity;
using Happengo.Api.Infrastructure.Persistence;
using NodaTime;

namespace Happengo.Api.Infrastructure.Auth;

internal sealed class ViewerMiddleware(RequestDelegate next)
{
    // New write routes are blocked for suspended accounts by default.
    private static readonly (string Method, PathString Path)[] SuspensionWriteAllowlist =
        [(HttpMethods.Put, new PathString("/v1/me/attendance-sharing"))];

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
            if (AllowsImportService.IsMachine(context.User))
            {
                if (context.GetEndpoint()?.Metadata.GetMetadata<AllowsImportService>() is null)
                {
                    await Problems.Forbidden("Service accounts can only upload event imports.").ExecuteAsync(context);
                    return;
                }

                await next(context);
                return;
            }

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
                    && !IsViewReceipt(method, context.Request.Path)
                    && !SuspensionWriteAllowlist.Any(route => HttpMethods.Equals(route.Method, method) && route.Path == context.Request.Path))
                {
                    await Problems.AccountSuspended(user.SuspendedUntil?.ToDateTimeOffset()).ExecuteAsync(context);
                    return;
                }
            }
        }

        await next(context);
    }

    private static bool IsViewReceipt(string method, PathString path)
    {
        if (!HttpMethods.IsPost(method) || !path.StartsWithSegments("/v1/events", out var remainder)) return false;
        var segments = remainder.Value?.Split('/');
        return segments is ["", { Length: 36 } id, var action] && Guid.TryParseExact(id, "D", out _)
            && action.Equals("views", StringComparison.OrdinalIgnoreCase);
    }
}
