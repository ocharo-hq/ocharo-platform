using System.Text.Json.Serialization;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Commands;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

namespace OcharoCatalogue.Api.Catalogue.ProductReleases.Requests;

/// <summary>Represents the body of a request to publish the products, or to put an older release back.</summary>
/// <param name="Fingerprint">The fingerprint of the changes the person reviewed.</param>
/// <param name="Note">Why the products are published.</param>
/// <param name="IsRemovalAllowed">Whether what the live release shows may leave the public site.</param>
public sealed record PublishProductReleaseApiRequest(
    string? Fingerprint,
    string? Note,
    [property: JsonPropertyName("allowRemovals")] bool IsRemovalAllowed = false);

/// <summary>Extends <see cref="PublishProductReleaseApiRequest"/> with its mapping to the commands it sends.</summary>
public static class PublishProductReleaseApiRequestExtensions
{
    /// <summary>Maps the request to the command publishing the products.</summary>
    /// <param name="request">The request body.</param>
    public static ProductReleasePublishCommand ToCommand(this PublishProductReleaseApiRequest request)
    {
        return new ProductReleasePublishCommand { Approval = request.ToApproval() };
    }

    /// <summary>Maps the request to the command putting release <paramref name="id"/> back.</summary>
    /// <param name="request">The request body.</param>
    /// <param name="id">The older release's id from the route.</param>
    public static ProductReleaseActivateCommand ToCommand(this PublishProductReleaseApiRequest request, Guid id)
    {
        return new ProductReleaseActivateCommand { Id = id, Approval = request.ToApproval() };
    }

    private static ProductReleaseApproval ToApproval(this PublishProductReleaseApiRequest request)
    {
        return new ProductReleaseApproval(request.Fingerprint, request.Note, request.IsRemovalAllowed);
    }
}
