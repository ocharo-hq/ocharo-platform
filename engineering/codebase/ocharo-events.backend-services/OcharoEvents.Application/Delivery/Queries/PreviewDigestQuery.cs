using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Queries;

/// <summary>Requests preview digest for the current organization.</summary>
public sealed record PreviewDigestQuery(string Catalog, Guid Id)
    : IQuery<AppResult<DigestPreviewModel>>;
