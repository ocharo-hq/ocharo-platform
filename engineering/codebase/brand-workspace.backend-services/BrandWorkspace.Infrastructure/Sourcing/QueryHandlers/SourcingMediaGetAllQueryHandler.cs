using BrandWorkspace.Application.Foundation.Models;
using BrandWorkspace.Application.Sourcing.Models;
using BrandWorkspace.Application.Sourcing.Queries;
using BrandWorkspace.Domain.Sourcing.Models;
using BrandWorkspace.Infrastructure.Sourcing.Services;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Sourcing.QueryHandlers;

/// <summary>Handles <see cref="SourcingMediaGetAllQuery"/>.</summary>
public sealed class SourcingMediaGetAllQueryHandler(SourcingService service)
    : IQueryHandler<SourcingMediaGetAllQuery, AppResult<ListPage<SourcingMedia>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ListPage<SourcingMedia>>> HandleAsync(
        SourcingMediaGetAllQuery request,
        CancellationToken cancellationToken)
    {
        var media = await service.GetMediaAsync(
            request.Access,
            request.SupplierId,
            request.Unassigned,
            request.Limit,
            request.Offset,
            cancellationToken);
        return AppResult<ListPage<SourcingMedia>>.Ok(media);
    }
}
