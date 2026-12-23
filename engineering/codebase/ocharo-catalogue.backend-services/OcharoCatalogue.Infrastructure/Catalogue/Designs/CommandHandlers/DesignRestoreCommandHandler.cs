using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Designs.Commands;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Designs.CommandHandlers;

/// <summary>Handles <see cref="DesignRestoreCommand"/>.</summary>
public sealed class DesignRestoreCommandHandler(IDesignRepository designs, TimeProvider timeProvider)
    : ICommandHandler<DesignRestoreCommand, AppResult<CatalogueDesignDetail>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<CatalogueDesignDetail>> HandleAsync(
        DesignRestoreCommand request,
        CancellationToken ct)
    {
        var restored = await designs.RestoreAsync(
            request.Id,
            request.ExpectedRevision,
            timeProvider.GetUtcNow(),
            ct);
        return AppResult<CatalogueDesignDetail>.Ok(DesignProjections.ToDetail(restored));
    }
}
