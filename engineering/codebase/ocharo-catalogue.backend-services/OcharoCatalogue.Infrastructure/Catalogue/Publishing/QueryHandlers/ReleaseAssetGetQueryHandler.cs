using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.QueryHandlers;

/// <summary>Handles <see cref="ReleaseAssetGetQuery"/>.</summary>
public sealed class ReleaseAssetGetQueryHandler(IDesignRepository designs, ReleaseAssetService assets)
    : IQueryHandler<ReleaseAssetGetQuery, AppResult<ReleaseAssetDelivery>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ReleaseAssetDelivery>> HandleAsync(
        ReleaseAssetGetQuery request,
        CancellationToken ct)
    {
        var record = await designs.ReleaseAsync(request.ReleaseId, ct);
        return record?.DesignId == request.DesignId
            ? await assets.OpenAsync(
                CatalogueJson.Read<CataloguePreparedRelease>(record.Json),
                request.Asset,
                request.IsPreview,
                ct)
            : AppResult<ReleaseAssetDelivery>.Fail(CatalogueErrors.NotFound("Prepared release"));
    }
}
