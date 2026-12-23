using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Infrastructure.Brand.Extensions;
using OcharoBrand.Infrastructure.Brand.FoundationServices;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.CommandHandlers;

/// <summary>Handles <see cref="LogoCurrentSetCommand"/>; consumers see the change after the next release.</summary>
public sealed class LogoCurrentSetCommandHandler(
    IDraftRepository drafts, ILogoVersionRepository logoVersions, BrandDraftService view, TimeProvider time)
    : ICommandHandler<LogoCurrentSetCommand, AppResult<DraftView>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<DraftView>> HandleAsync(LogoCurrentSetCommand request, CancellationToken ct)
    {
        var version = await logoVersions.GetByIdAsync(request.VersionId, ct);
        if (version is null)
            return AppResult<DraftView>.Fail(BrandErrors.NotFound("Logo version"));
        if (version.Slot != request.Slot)
            return AppResult<DraftView>.Fail(BrandErrors.Invalid("That file belongs to a different slot."));
        var stored = await drafts.GetAsync(ct);
        if (stored is null)
            return AppResult<DraftView>.Fail(BrandErrors.NotFound("Brand draft"));

        var draft = stored.ToDraft();
        var next = draft with { CurrentLogos = new Dictionary<string, string>(draft.CurrentLogos) { [request.Slot] = version.Id } };
        var saved = await drafts.SaveAsync(
            next.ToEntity(request.ExpectedRevision + 1, time.GetUtcNow(), request.Actor), request.ExpectedRevision,
            $"Logo {request.Slot} → {version.ToLogoVersion().FileName}", ct);
        if (saved is Result<DraftEntity>.Failure conflict)
            return AppResult<DraftView>.Fail(conflict.Error);
        return (await view.GetViewAsync(ct)).ToAppResult();
    }
}
