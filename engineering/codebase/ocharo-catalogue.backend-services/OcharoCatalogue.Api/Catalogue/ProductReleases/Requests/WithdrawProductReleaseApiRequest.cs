using OcharoCatalogue.Application.Catalogue.ProductReleases.Commands;

namespace OcharoCatalogue.Api.Catalogue.ProductReleases.Requests;

/// <summary>Represents the body of a request to withdraw the live product release.</summary>
/// <param name="Reason">Why it is withdrawn.</param>
public sealed record WithdrawProductReleaseApiRequest(string? Reason);

/// <summary>Extends <see cref="WithdrawProductReleaseApiRequest"/> with its mapping to the withdraw command.</summary>
public static class WithdrawProductReleaseApiRequestExtensions
{
    /// <summary>Maps the request to the command withdrawing release <paramref name="id"/>.</summary>
    /// <param name="request">The request body.</param>
    /// <param name="id">The release id from the route.</param>
    public static ProductReleaseWithdrawCommand ToCommand(this WithdrawProductReleaseApiRequest request, Guid id)
    {
        return new ProductReleaseWithdrawCommand { Id = id, Reason = request.Reason };
    }
}
