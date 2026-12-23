using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Caches;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.QueryHandlers;

/// <summary>Handles <see cref="PublicCatalogueGetQuery"/>.</summary>
public sealed class PublicCatalogueGetQueryHandler(
    LatestProductReleaseService latestReleases,
    ProductReleaseCache cache)
    : IQueryHandler<PublicCatalogueGetQuery, AppResult<PublicFeed>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<PublicFeed>> HandleAsync(PublicCatalogueGetQuery request, CancellationToken ct)
    {
        if (!CatalogueLocales.Supported(request.Locale))
        {
            return AppResult<PublicFeed>.Fail(CatalogueErrors.Invalid("Unsupported catalogue language."));
        }

        if (await latestReleases.FindAsync(ct) is not { } latest)
        {
            return AppResult<PublicFeed>.Fail(CatalogueErrors.NoProductRelease());
        }

        var id = latest.Release.Id;
        var version = latest.Release.IsLive ? $"{id:N}" : $"{id:N}-withdrawn";
        var feed = cache.GetFeed(
            version,
            id,
            request.Locale,
            () => PublicCatalogueMapper.ToFeed(latest, request.Locale));
        return AppResult<PublicFeed>.Ok(new PublicFeed(version, feed));
    }
}
