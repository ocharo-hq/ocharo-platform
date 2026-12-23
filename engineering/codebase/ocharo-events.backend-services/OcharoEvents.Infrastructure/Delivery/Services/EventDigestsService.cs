using OcharoEvents.Application.Delivery.Commands;
using OcharoEvents.Application.Delivery.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Infrastructure.Delivery.Services;

/// <summary>Provides the organization's Telegram delivery from WoD Events' scheduled digests.</summary>
public sealed class EventDigestsService(IEventDigestsBroker digests, EventsCallService events)
{
    /// <summary>Lists the organization's digests of the catalog.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The digests.</returns>
    public Task<Result<IReadOnlyList<DigestModel>>> ListAsync(string catalog, CancellationToken token) =>
        events.SendAsync(catalog, nameof(ListDigestsQuery), served => digests.ListAsync(served, token));

    /// <summary>Gets one digest.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The digest.</returns>
    public Task<Result<DigestModel>> GetAsync(string catalog, Guid id, CancellationToken token) =>
        events.SendAsync(catalog, nameof(GetDigestQuery), served => digests.GetAsync(served, id, token));

    /// <summary>Creates a digest for the organization.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="spec">The digest to store.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The stored digest.</returns>
    public Task<Result<DigestModel>> CreateAsync(string catalog, DigestSpec spec, CancellationToken token) =>
        events.SendAsync(catalog, nameof(CreateDigestCommand), served => digests.CreateAsync(served, spec, token));

    /// <summary>Replaces a digest at the revision the page read.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="spec">The replacement.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The stored digest.</returns>
    public Task<Result<DigestModel>> UpdateAsync(string catalog, Guid id, DigestSpec spec, CancellationToken token) =>
        events.SendAsync(catalog, nameof(UpdateDigestCommand), served => digests.UpdateAsync(served, id, spec, token));

    /// <summary>Deletes a digest and its run history at the revision the page read.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="expectedRevision">The revision the page read.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The removed digest.</returns>
    public Task<Result<DigestModel>> DeleteAsync(string catalog, Guid id, int expectedRevision, CancellationToken token) =>
        events.SendAsync(
            catalog, nameof(DeleteDigestCommand), served => digests.DeleteAsync(served, id, expectedRevision, token));

    /// <summary>Renders the digest now without sending: the texts a send now would send.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The preview.</returns>
    public Task<Result<DigestPreviewModel>> PreviewAsync(string catalog, Guid id, CancellationToken token) =>
        events.SendAsync(catalog, nameof(PreviewDigestQuery), served => digests.PreviewAsync(served, id, token));

    /// <summary>Runs the digest now, outside its schedule, and sends it to every recipient.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The run.</returns>
    public Task<Result<DigestRunModel>> SendNowAsync(string catalog, Guid id, CancellationToken token) =>
        events.SendAsync(catalog, nameof(SendDigestCommand), served => digests.SendNowAsync(served, id, token));

    /// <summary>Lists the digest's runs, newest first.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="query">The cursor and the page size.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>One page of runs.</returns>
    public Task<Result<DigestRunPage>> ListRunsAsync(string catalog, Guid id, DigestRunQuery query, CancellationToken token) =>
        events.SendAsync(
            catalog, nameof(ListDigestRunsQuery), served => digests.ListRunsAsync(served, id, query, token));
}
