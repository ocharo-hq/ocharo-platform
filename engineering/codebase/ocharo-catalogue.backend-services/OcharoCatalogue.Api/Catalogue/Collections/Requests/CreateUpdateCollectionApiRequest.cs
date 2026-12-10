using OcharoCatalogue.Application.Catalogue.Collections.Commands;
using OcharoCatalogue.Application.Catalogue.Collections.Models;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Api.Catalogue.Collections.Requests;

/// <summary>Holds the editable fields of a collection.</summary>
public sealed record CreateUpdateCollectionApiRequest
{
    public int? ExpectedRevision { get; init; }
    public string? Id { get; init; }
    public required CollectionNames Names { get; init; }
    public string? Description { get; init; }
    public IReadOnlyList<string>? ProductIds { get; init; }
    public bool IsPublished { get; init; }
    public int SortOrder { get; init; }
}

/// <summary>Maps collection bodies to create and update commands.</summary>
internal static class CreateUpdateCollectionApiRequestExtensions
{
    internal static CollectionCreateCommand ToCommand(this CreateUpdateCollectionApiRequest request)
    {
        return new CollectionCreateCommand { Input = ToInput(request) };
    }

    internal static CollectionUpdateCommand ToCommand(this CreateUpdateCollectionApiRequest request, string id)
    {
        return new CollectionUpdateCommand { Id = id, Input = ToInput(request) };
    }

    private static CollectionInput ToInput(CreateUpdateCollectionApiRequest request)
    {
        return new CollectionInput(request.ExpectedRevision, request.Id, request.Names, request.Description,
            request.ProductIds ?? [], request.IsPublished, request.SortOrder);
    }
}
