using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;
using OcharoCatalogue.Domain.Catalogue.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.QueryHandlers;

/// <summary>Handles <see cref="EditionGetAllQuery"/>.</summary>
public sealed class EditionGetAllQueryHandler(IDesignRepository designs)
    : IQueryHandler<EditionGetAllQuery, AppResult<IReadOnlyList<PublishedEditionSummary>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<PublishedEditionSummary>>> HandleAsync(
        EditionGetAllQuery request,
        CancellationToken ct)
    {
        if (!CatalogueLocales.Supported(request.Locale))
        {
            var error = CatalogueErrors.Invalid("Choose a supported catalogue language.");
            return AppResult<IReadOnlyList<PublishedEditionSummary>>.Fail(error);
        }

        return AppResult<IReadOnlyList<PublishedEditionSummary>>.Ok(await designs.EditionsAsync(request.Locale, ct));
    }
}
