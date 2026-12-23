using BrandWorkspace.Application.Commerce.Queries;
using BrandWorkspace.Application.Commerce.Repositories;
using BrandWorkspace.Application.Foundation.Constants;
using BrandWorkspace.Application.Foundation.Models;
using BrandWorkspace.Domain.Commerce.Models;
using BrandWorkspace.Infrastructure.Commerce.Services;
using BrandWorkspace.Infrastructure.Foundation.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Commerce.QueryHandlers;

/// <summary>Handles <see cref="ReleaseGetAllQuery"/>.</summary>
public sealed class ReleaseGetAllQueryHandler(ICommerceRepository repository)
    : IQueryHandler<ReleaseGetAllQuery, AppResult<ListPage<CommerceReleaseSummary>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ListPage<CommerceReleaseSummary>>> HandleAsync(
        ReleaseGetAllQuery request,
        CancellationToken cancellationToken)
    {
        CommerceRules.Require(
            request.Limit is >= 1 and <= ListPageConstants.MaximumLimit
            && request.Offset is >= 0 and <= ListPageConstants.MaximumOffset,
            "Limit must be 1 to 100 and offset must be 0 to 1000000.");
        Result<ListPage<CommerceReleaseSummary>> releases = await repository.ReleasesAsync(
            request.Access.OrganizationId,
            request.BrandId,
            request.Limit,
            request.Offset,
            cancellationToken);
        return releases.ToAppResult();
    }
}
