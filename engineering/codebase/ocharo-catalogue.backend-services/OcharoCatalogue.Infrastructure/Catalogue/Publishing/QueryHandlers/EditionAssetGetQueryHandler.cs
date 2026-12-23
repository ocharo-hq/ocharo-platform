using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.QueryHandlers;

/// <summary>Handles <see cref="EditionAssetGetQuery"/>.</summary>
public sealed class EditionAssetGetQueryHandler(IDesignRepository designs, ReleaseAssetService assets)
    : IQueryHandler<EditionAssetGetQuery, AppResult<ReleaseAssetDelivery>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ReleaseAssetDelivery>> HandleAsync(
        EditionAssetGetQuery request,
        CancellationToken ct)
    {
        // An unknown language names no edition, and one holding a NUL is text PostgreSQL refuses.
        var record = CatalogueLocales.Supported(request.Locale)
            ? await designs.PublishedAsync(
                request.Slug,
                request.Locale,
                request.ReleaseId,
                ct)
            : null;
        return record is null
            ? AppResult<ReleaseAssetDelivery>.Fail(CatalogueErrors.NotFound("Published catalogue"))
            : await assets.OpenAsync(
                CatalogueJson.Read<CataloguePreparedRelease>(record.Json),
                request.Asset,
                request.IsPreview,
                ct);
    }
}
