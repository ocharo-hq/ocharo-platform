using Microsoft.Extensions.Logging;
using OcharoCatalogue.Application.Catalogue.Importing.Commands;
using OcharoCatalogue.Application.Catalogue.Importing.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Importing.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Importing.CommandHandlers;

/// <summary>Handles <see cref="WorkspaceImportCommand"/>.</summary>
public sealed partial class WorkspaceImportCommandHandler(
    WorkspaceImportService imports,
    TimeProvider timeProvider,
    ILogger<WorkspaceImportCommandHandler> logger) : ICommandHandler<WorkspaceImportCommand, AppResult<ImportReport>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ImportReport>> HandleAsync(WorkspaceImportCommand request, CancellationToken ct)
    {
        var started = timeProvider.GetTimestamp();
        var imported = await imports.ImportAsync(request.Input, ct);
        if (imported is AppResult<ImportReport>.Success { Data: var report })
        {
            LogWorkspaceImported(
                report.Scanned,
                report.Created,
                report.Updated,
                report.Unchanged,
                report.Warnings.Count,
                (long)timeProvider.GetElapsedTime(started).TotalMilliseconds);
        }

        return imported;
    }

    [LoggerMessage(EventId = 8289, Level = LogLevel.Information,
        Message = "Workspace imported in {ElapsedMs}ms: {ScannedCount} records scanned, {InsertedCount} inserted, "
            + "{UpdatedCount} updated, {UnchangedCount} unchanged, {WarningCount} warnings")]
    private partial void LogWorkspaceImported(
        int scannedCount,
        int insertedCount,
        int updatedCount,
        int unchangedCount,
        int warningCount,
        long elapsedMs);
}
