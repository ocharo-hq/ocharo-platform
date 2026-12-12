using BrandWorkspace.Application.Commerce.Queries;
using BrandWorkspace.Application.Commerce.Repositories;
using BrandWorkspace.Domain.Commerce.Models;
using BrandWorkspace.Infrastructure.Foundation.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Commerce.QueryHandlers;

/// <summary>Handles <see cref="CreativeImportGetAllQuery"/>.</summary>
public sealed class CreativeImportGetAllQueryHandler(ICommerceRepository repository)
    : IQueryHandler<CreativeImportGetAllQuery, AppResult<IReadOnlyList<CreativeImport>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<CreativeImport>>> HandleAsync(
        CreativeImportGetAllQuery request,
        CancellationToken cancellationToken)
    {
        Result<IReadOnlyList<CreativeImport>> imports = await repository.CreativeImportsAsync(
            request.Access.OrganizationId,
            request.BrandId,
            cancellationToken);
        return imports.ToAppResult();
    }
}
