using OcharoCatalogue.Application.Catalogue.ProductReleases.Commands;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Queries;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>Product release commands and queries.</summary>
public sealed class TestProductReleases(CatalogueClient client)
{
    public Task<IReadOnlyList<ProductReleaseSummary>> GetAllAsync() => client.SendAsync(new ProductReleaseGetAllQuery());

    public Task<ProductReleaseDetail> GetAsync(Guid id) => client.SendAsync(new ProductReleaseGetByIdQuery { Id = id });

    public Task<ProductReleaseChanges> ChangesAsync() => client.SendAsync(new ProductReleaseChangesGetQuery());

    public Task<ProductReleaseSummary> PublishAsync(string? fingerprint, string? note = "Reviewed", bool allowRemovals = false) =>
        client.SendAsync(new ProductReleasePublishCommand { Approval = new(fingerprint, note, allowRemovals) });

    /// <summary>Publishes the products as they are saved now, whatever that takes off the feed.</summary>
    public async Task<ProductReleaseSummary> PublishNowAsync() => await PublishAsync((await ChangesAsync()).Fingerprint, allowRemovals: true);

    public Task<ProductReleaseSummary> WithdrawAsync(Guid id, string? reason = "Wrong prices") =>
        client.SendAsync(new ProductReleaseWithdrawCommand { Id = id, Reason = reason });
}
