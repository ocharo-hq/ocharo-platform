using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Application.Catalogue.Designs.Queries;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Designs.QueryHandlers;

/// <summary>Handles <see cref="DesignRevisionGetAllQuery"/>.</summary>
public sealed class DesignRevisionGetAllQueryHandler(IDesignRepository designs)
    : IQueryHandler<DesignRevisionGetAllQuery, AppResult<IReadOnlyList<DesignRevisionSummary>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<DesignRevisionSummary>>> HandleAsync(
        DesignRevisionGetAllQuery request,
        CancellationToken ct)
    {
        // Every design has at least the revision that created it, so no revision means no design.
        var revisions = await designs.RevisionsAsync(request.Id, ct);
        return revisions.Count == 0
            ? AppResult<IReadOnlyList<DesignRevisionSummary>>.Fail(CatalogueErrors.NotFound("Catalogue design"))
            : AppResult<IReadOnlyList<DesignRevisionSummary>>.Ok(revisions);
    }
}
