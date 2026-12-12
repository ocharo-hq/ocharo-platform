using BrandWorkspace.Application.Sourcing.Queries;
using BrandWorkspace.Domain.Sourcing.Models;
using BrandWorkspace.Infrastructure.Foundation.Extensions;
using BrandWorkspace.Infrastructure.Sourcing.Services;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Sourcing.QueryHandlers;

/// <summary>Handles <see cref="SupplierGetQuery"/>.</summary>
public sealed class SupplierGetQueryHandler(SourcingService service)
    : IQueryHandler<SupplierGetQuery, AppResult<Supplier>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<Supplier>> HandleAsync(
        SupplierGetQuery request,
        CancellationToken cancellationToken)
    {
        Result<Supplier> supplier = await service.GetSupplierAsync(
            request.Access,
            request.SupplierId,
            cancellationToken);
        return supplier.ToAppResult();
    }
}
