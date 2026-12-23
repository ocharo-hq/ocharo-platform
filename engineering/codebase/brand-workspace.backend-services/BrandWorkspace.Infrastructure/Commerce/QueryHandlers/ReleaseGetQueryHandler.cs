using BrandWorkspace.Application.Commerce.Queries;
using BrandWorkspace.Application.Commerce.Repositories;
using BrandWorkspace.Domain.Commerce.Models;
using BrandWorkspace.Infrastructure.Foundation.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Commerce.QueryHandlers;

/// <summary>Handles <see cref="ReleaseGetQuery"/>.</summary>
public sealed class ReleaseGetQueryHandler(ICommerceRepository repository)
    : IQueryHandler<ReleaseGetQuery, AppResult<CommerceRelease>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<CommerceRelease>> HandleAsync(
        ReleaseGetQuery request,
        CancellationToken cancellationToken)
    {
        Result<CommerceRelease> release = await repository.ReleaseAsync(
            request.Access.OrganizationId,
            request.BrandId,
            request.ReleaseId,
            cancellationToken);
        return release.ToAppResult();
    }
}
