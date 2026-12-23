using Microsoft.Extensions.Logging;
using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Infrastructure.Brand.Caching;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.CommandHandlers;

/// <summary>Handles <see cref="ConsumerTouchCommand"/>: a known Ocharo app is recorded, others ignored.</summary>
/// <remarks>The caller is anonymous, so a name creates no row by itself; a failed write fails no read.</remarks>
public sealed partial class ConsumerTouchCommandHandler(
    IConsumerRepository consumers, ConsumerTouchTracker tracker, TimeProvider time, ILogger<ConsumerTouchCommandHandler> logger)
    : ICommandHandler<ConsumerTouchCommand, AppResult<Unit>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<Unit>> HandleAsync(ConsumerTouchCommand request, CancellationToken ct)
    {
        var name = request.App?.Trim().ToLowerInvariant() ?? "";
        if (!BrandConsumerConstants.Apps.Contains(name) || !tracker.TryClaim(name, request.Release))
            return AppResult<Unit>.Ok(Unit.Value);

        try
        {
            await consumers.UpsertAsync(new ConsumerEntity
            {
                App = name, LastSeenAt = time.GetUtcNow(), LastRelease = request.Release, LastPath = request.Path,
            }, ct);
        }
        catch (Exception failure) when (failure is not OperationCanceledException)
        {
            LogTouchFailed(logger, failure, name);
        }

        return AppResult<Unit>.Ok(Unit.Value);
    }

    [LoggerMessage(EventId = 8273, Level = LogLevel.Warning, Message = "Could not record that {App} read the public kit")]
    private static partial void LogTouchFailed(ILogger logger, Exception failure, string app);
}
