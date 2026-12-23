using BrandWorkspace.Infrastructure.Files.Services;
using BrandWorkspace.Infrastructure.Files.Settings;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace BrandWorkspace.Infrastructure.Files.BackgroundServices;

/// <summary>Runs the file id backfill once after the host starts, so WoD Files never delays or fails a boot.</summary>
public sealed partial class DeskFilesBackfillBackgroundService(
    IServiceScopeFactory scopes,
    DeskFilesSettings settings,
    TimeProvider time,
    ILogger<DeskFilesBackfillBackgroundService> logger) : BackgroundService
{
    /// <inheritdoc />
    /// <remarks>A failed or timed-out run leaves rows on their PostgreSQL bytes; the next start tries again.</remarks>
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!settings.IsConfigured) return;
        using var bound = new CancellationTokenSource(settings.BackfillTimeout, time);
        using var run = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken, bound.Token);
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<DeskFilesBackfill>().RunAsync(run.Token);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutdown ends the run; the next start takes it up again.
        }
        catch (Exception exception)
        {
            LogBackfillStopped(exception);
        }
    }

    [LoggerMessage(EventId = 8322, Level = LogLevel.Warning,
        Message = "File id backfill stopped; unfilled rows keep reading PostgreSQL until the next start")]
    private partial void LogBackfillStopped(Exception exception);
}
