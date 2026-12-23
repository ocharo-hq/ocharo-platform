using Microsoft.Extensions.Logging;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Publishing.Commands;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.CommandHandlers;

/// <summary>Handles <see cref="ReleaseWithdrawCommand"/>.</summary>
public sealed partial class ReleaseWithdrawCommandHandler(
    IDesignRepository designs,
    TimeProvider timeProvider,
    ILogger<ReleaseWithdrawCommandHandler> logger) : ICommandHandler<ReleaseWithdrawCommand, AppResult<Guid>>
{
    private const int MaximumAttempts = 5;

    /// <inheritdoc />
    public async ValueTask<AppResult<Guid>> HandleAsync(ReleaseWithdrawCommand request, CancellationToken ct)
    {
        var revision = request.ExpectedRevision;
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await designs.WithdrawAsync(
                    request.DesignId,
                    revision,
                    timeProvider.GetUtcNow(),
                    ct);
                LogDesignWithdrawn(request.DesignId);
                return AppResult<Guid>.Ok(request.DesignId);
            }
            catch (AppException exception) when (exception.Error.Type == AppErrorType.Conflict
                && attempt < MaximumAttempts)
            {
                // An edit saved meanwhile never refuses a takedown; an archived design has nothing public to take down.
                if (await designs.GetAsync(request.DesignId, ct) is not { Archived: false } design)
                {
                    throw;
                }

                revision = design.Revision;
            }
        }
    }

    [LoggerMessage(EventId = 8288, Level = LogLevel.Information,
        Message = "Every published release of design {DesignId} withdrawn")]
    private partial void LogDesignWithdrawn(Guid designId);
}
