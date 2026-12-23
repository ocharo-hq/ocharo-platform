using OcharoCatalogue.Application.Catalogue.Collections.Commands;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Collections.CommandHandlers;

/// <summary>Handles <see cref="CollectionDeleteCommand"/>.</summary>
public sealed class CollectionDeleteCommandHandler(ICatalogueRepository repository, TimeProvider timeProvider)
    : ICommandHandler<CollectionDeleteCommand, AppResult<string>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<string>> HandleAsync(CollectionDeleteCommand request, CancellationToken ct)
    {
        if (request.ExpectedRevision is not { } expectedRevision)
        {
            return AppResult<string>.Fail(
                CatalogueErrors.Invalid("Send the revision you are deleting (expectedRevision)."));
        }

        await repository.DeleteCollectionAsync(
            request.Id,
            expectedRevision,
            timeProvider.GetUtcNow(),
            ct);
        return AppResult<string>.Ok(request.Id);
    }
}
