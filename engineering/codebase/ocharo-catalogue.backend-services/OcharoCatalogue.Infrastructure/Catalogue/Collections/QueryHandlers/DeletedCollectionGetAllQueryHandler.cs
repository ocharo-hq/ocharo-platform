using OcharoCatalogue.Application.Catalogue.Collections.Models;
using OcharoCatalogue.Application.Catalogue.Collections.Queries;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Infrastructure.Catalogue.Collections.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Collections.QueryHandlers;

/// <summary>Handles <see cref="DeletedCollectionGetAllQuery"/>.</summary>
public sealed class DeletedCollectionGetAllQueryHandler(ICatalogueRepository repository)
    : IQueryHandler<DeletedCollectionGetAllQuery, AppResult<IReadOnlyList<DeletedCollection>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<DeletedCollection>>> HandleAsync(
        DeletedCollectionGetAllQuery request,
        CancellationToken ct)
    {
        var deletions = await repository.GetCollectionDeletionsAsync(ct);
        return AppResult<IReadOnlyList<DeletedCollection>>.Ok(deletions.Select(CollectionDetails.ToDeleted).ToArray());
    }
}
