using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Application.Catalogue.Designs.Queries;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Designs.QueryHandlers;

/// <summary>Handles <see cref="DesignGetAllQuery"/>.</summary>
public sealed class DesignGetAllQueryHandler(IDesignRepository designs)
    : IQueryHandler<DesignGetAllQuery, AppResult<IReadOnlyList<CatalogueDesignSummary>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<CatalogueDesignSummary>>> HandleAsync(
        DesignGetAllQuery request,
        CancellationToken ct)
    {
        return AppResult<IReadOnlyList<CatalogueDesignSummary>>.Ok(await designs.SummariesAsync(request.Archived, ct));
    }
}
