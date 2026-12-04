using Happengo.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Events.Views;

internal sealed class EventViewRetention(IServiceScopeFactory scopes, IClock clock,
    IConfiguration config, ILogger<EventViewRetention> logger) : BackgroundService
{
    internal const int DefaultRetentionDays = 30;

    internal static Task<int> DeleteExpiredAsync(HappengoDbContext db, Instant cutoff, CancellationToken ct) =>
        db.Set<EventView>().Where(view => view.CreatedAt < cutoff).ExecuteDeleteAsync(ct);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var days = config.GetValue("EventViews:RetentionDays", DefaultRetentionDays);
        var retention = Duration.FromDays(days > 0 ? days : DefaultRetentionDays);
        using var timer = new PeriodicTimer(TimeSpan.FromDays(1));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await DeleteExpiredAsync(scope.ServiceProvider.GetRequiredService<HappengoDbContext>(),
                    clock.GetCurrentInstant() - retention, stoppingToken);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogError(exception, "Could not delete expired event views");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
