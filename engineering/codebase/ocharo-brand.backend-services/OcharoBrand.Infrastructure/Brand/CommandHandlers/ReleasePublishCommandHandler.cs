using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Infrastructure.Brand.Caching;
using OcharoBrand.Infrastructure.Brand.Extensions;
using OcharoBrand.Infrastructure.Brand.FoundationServices;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.CommandHandlers;

/// <summary>Handles <see cref="ReleasePublishCommand"/>: freezes the draft as the next release, which every consumer following
/// "latest" picks up.</summary>
public sealed class ReleasePublishCommandHandler(
    IDraftRepository drafts, ILogoVersionRepository logoVersions, IReleaseRepository releases, PublicKitCache kit, TimeProvider time)
    : ICommandHandler<ReleasePublishCommand, AppResult<ReleaseSummary>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ReleaseSummary>> HandleAsync(ReleasePublishCommand request, CancellationToken ct)
    {
        var stored = await drafts.GetAsync(ct);
        if (stored is null)
            return AppResult<ReleaseSummary>.Fail(BrandErrors.NotFound("Brand draft"));
        if (stored.Revision != request.ExpectedRevision)
            return AppResult<ReleaseSummary>.Fail(BrandErrors.Conflict("The draft changed since you opened it. Reload before publishing."));

        var draft = stored.ToDraft();
        var versions = (await logoVersions.GetByIdsAsync(draft.CurrentLogos.Values.Distinct().ToList(), ct))
            .Select(version => version.ToLogoVersion()).ToDictionary(version => version.Id);
        var logos = draft.CurrentLogos.Where(slot => versions.ContainsKey(slot.Value)).ToDictionary(slot => slot.Key, slot => versions[slot.Value]);
        if (!logos.ContainsKey(LogoSlots.OnLight) && !logos.ContainsKey(LogoSlots.Master))
            return AppResult<ReleaseSummary>.Fail(BrandErrors.Invalid("Choose a logo for the light-surface or master slot before publishing."));

        var latest = await releases.GetLatestAsync(ct);
        var changes = latest is null
            ? [ReleaseConstants.FirstReleaseChange]
            : BrandDraftService.Differences(latest.ToRelease(), draft, versions.Values.ToList());
        if (changes.Count == 0)
            return AppResult<ReleaseSummary>.Fail(BrandErrors.Conflict("Nothing changed since the last release."));

        var release = new BrandRelease(
            (latest?.Version ?? 0) + 1, time.GetUtcNow(), request.Note.ToCleanText() ?? string.Join("; ", changes), draft.Identity, logos);
        var created = await releases.CreateAsync(release.ToEntity(request.Actor), logos.Values.Select(logo => logo.Sha256).Distinct().ToList(), ct);
        if (created is Result<ReleaseEntity>.Failure conflict)
            return AppResult<ReleaseSummary>.Fail(conflict.Error);

        kit.Clear();
        return AppResult<ReleaseSummary>.Ok(new ReleaseSummary(release.Version, release.PublishedAt, request.Actor, release.Note, changes));
    }
}
