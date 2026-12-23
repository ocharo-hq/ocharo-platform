using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.QueryHandlers;

/// <summary>Handles <see cref="ReleaseGetByIdQuery"/>.</summary>
public sealed class ReleaseGetByIdQueryHandler(IDesignRepository designs)
    : IQueryHandler<ReleaseGetByIdQuery, AppResult<CataloguePreparedRelease>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<CataloguePreparedRelease>> HandleAsync(
        ReleaseGetByIdQuery request,
        CancellationToken ct)
    {
        var record = await designs.ReleaseAsync(request.ReleaseId, ct);
        return record?.DesignId == request.DesignId
            ? AppResult<CataloguePreparedRelease>.Ok(CatalogueJson.Read<CataloguePreparedRelease>(record.Json))
            : AppResult<CataloguePreparedRelease>.Fail(CatalogueErrors.NotFound("Prepared release"));
    }
}
