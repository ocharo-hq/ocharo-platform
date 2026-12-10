using OcharoEvents.Application.Delivery.Commands;
using OcharoEvents.Application.Delivery.Queries;
using OcharoEvents.Infrastructure.Delivery.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoW.Two.Sdk.Beta.Be.Events.Digests;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Delivery.Handlers;

internal sealed class DeliveryRequestHandler(EventDigestsService digests)
    : IQueryHandler<ListDigestsQuery, AppResult<IReadOnlyList<DigestModel>>>,
        IQueryHandler<GetDigestQuery, AppResult<DigestModel>>,
        IQueryHandler<PreviewDigestQuery, AppResult<DigestPreviewModel>>,
        IQueryHandler<ListDigestRunsQuery, AppResult<DigestRunPage>>,
        ICommandHandler<CreateDigestCommand, AppResult<DigestModel>>,
        ICommandHandler<UpdateDigestCommand, AppResult<DigestModel>>,
        ICommandHandler<DeleteDigestCommand, AppResult<DigestModel>>,
        ICommandHandler<SendDigestCommand, AppResult<DigestRunModel>>
{
    public async ValueTask<AppResult<IReadOnlyList<DigestModel>>> HandleAsync(
        ListDigestsQuery request, CancellationToken ct)
    {
        return (await digests.ListAsync(request.Catalog, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<DigestModel>> HandleAsync(
        GetDigestQuery request, CancellationToken ct)
    {
        return (await digests.GetAsync(request.Catalog, request.Id, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<DigestPreviewModel>> HandleAsync(
        PreviewDigestQuery request, CancellationToken ct)
    {
        return (await digests.PreviewAsync(request.Catalog, request.Id, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<DigestRunPage>> HandleAsync(
        ListDigestRunsQuery request, CancellationToken ct)
    {
        return (await digests.ListRunsAsync(request.Catalog, request.Id, request.Limit is { } size ? new DigestRunQuery { Cursor = request.Cursor, Limit = size } : new DigestRunQuery { Cursor = request.Cursor }, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<DigestModel>> HandleAsync(
        CreateDigestCommand request, CancellationToken ct)
    {
        return (await digests.CreateAsync(request.Catalog, request.Spec, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<DigestModel>> HandleAsync(
        UpdateDigestCommand request, CancellationToken ct)
    {
        return (await digests.UpdateAsync(request.Catalog, request.Id, request.Spec, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<DigestModel>> HandleAsync(
        DeleteDigestCommand request, CancellationToken ct)
    {
        return (await digests.DeleteAsync(request.Catalog, request.Id, request.ExpectedRevision, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<DigestRunModel>> HandleAsync(
        SendDigestCommand request, CancellationToken ct)
    {
        return (await digests.SendNowAsync(request.Catalog, request.Id, ct)).ToAppResult();
    }
}
