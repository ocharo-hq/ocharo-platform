using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Infrastructure.Brand.FoundationServices;

/// <summary>Provides the draft as every editing handler answers it, and what the next release changes.</summary>
public sealed class BrandDraftService(IDraftRepository drafts, ILogoVersionRepository logoVersions, IReleaseRepository releases)
{
    private static readonly List<string> SlotOrder = [.. LogoSlots.All];

    /// <summary>The draft with its logo versions (slot order, newest first) and its unpublished changes.</summary>
    public async Task<Result<DraftView>> GetViewAsync(CancellationToken ct)
    {
        var entity = await drafts.GetAsync(ct);
        if (entity is null)
            return Result<DraftView>.Fail(BrandErrors.NotFound("Brand draft"));
        var draft = entity.ToDraft();
        var logos = (await logoVersions.GetAllAsync(ct))
            .OrderBy(version => SlotOrder.IndexOf(version.Slot)).ThenByDescending(version => version.UploadedAt).ToList();
        var latest = await releases.GetLatestAsync(ct);
        var changes = latest is null
            ? ["Not published yet"]
            : Differences(latest.ToRelease(), draft, logos.Select(version => version.ToLogoVersion()).ToList());
        return Result<DraftView>.Ok(new DraftView(
            draft, entity.Revision, entity.UpdatedAt, BrandDocumentMapper.ToActor(entity.UpdatedBySubject, entity.UpdatedByName),
            logos.Select(version => version.ToModel()).ToList(), latest?.Version, changes));
    }

    /// <summary>Human-readable differences between a release and the draft (English labels for the operator).</summary>
    public static List<string> Differences(BrandRelease release, BrandDraft draft, IReadOnlyList<LogoVersion> versions)
    {
        var changes = new List<string>();
        var a = release.Identity;
        var b = draft.Identity;
        if (a.Name != b.Name) changes.Add($"Name: {a.Name} → {b.Name}");
        if (a.Descriptor != b.Descriptor || a.Tagline != b.Tagline || a.Location != b.Location || a.SpellingRule != b.SpellingRule || a.VoiceNotes != b.VoiceNotes)
            changes.Add("Texts");
        if (!a.Palette.SequenceEqual(b.Palette)) changes.Add("Colors");
        if (a.Typography != b.Typography) changes.Add("Fonts");
        if (!a.Links.SequenceEqual(b.Links)) changes.Add("Links");
        var byId = versions.ToDictionary(v => v.Id);
        foreach (var slot in LogoSlots.All)
        {
            var before = release.Logos.GetValueOrDefault(slot)?.Id;
            var after = draft.CurrentLogos.GetValueOrDefault(slot);
            if (before != after) changes.Add($"Logo {slot}: {(after is not null && byId.TryGetValue(after, out var v) ? v.FileName : "removed")}");
        }

        return changes;
    }
}
