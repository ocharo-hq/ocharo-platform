using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using WoD.Sdk.Beta.Be.Foundation.Paging;
using WoD.Sdk.Beta.Be.Foundation.Paging.Models;
using WoD.Sdk.Beta.Be.Web.Contracts.Paging;

namespace OcharoCatalogue.Api.Catalogue.ProductReleases.Mappers;

/// <summary>Maps the page a caller asks for to the one served, and its releases to the answer.</summary>
public static class ProductReleasePageMapper
{
    /// <summary>Maps <paramref name="request"/> to its page: the first, of the usual size, by default.</summary>
    /// <param name="request">The page asked for.</param>
    public static IndexedPaginationModel ToPage(PageApiRequest request)
    {
        return new IndexedPaginationModel
        {
            PageIndex = ((IIndexedPagination)request).PageIndex,
            PageSize = PageSizeMapper.Clamp(request.PageSize),
        };
    }

    /// <summary>Maps the releases of <paramref name="page"/> to the answer.</summary>
    /// <param name="releases">The releases with their total.</param>
    /// <param name="page">The page served.</param>
    public static PageDto<ProductReleaseSummary> ToDto(ProductReleasePage releases, IndexedPaginationModel page)
    {
        return new PageDto<ProductReleaseSummary>
        {
            Items = releases.Releases,
            PageNumber = page.PageIndex + 1,
            PageSize = page.PageSize,
            TotalCount = releases.TotalCount,
        };
    }
}
