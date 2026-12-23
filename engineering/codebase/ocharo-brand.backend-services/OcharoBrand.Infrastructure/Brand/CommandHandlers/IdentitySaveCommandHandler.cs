using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Infrastructure.Brand.Extensions;
using OcharoBrand.Infrastructure.Brand.FoundationServices;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.CommandHandlers;

/// <summary>Handles <see cref="IdentitySaveCommand"/>.</summary>
public sealed class IdentitySaveCommandHandler(IDraftRepository drafts, BrandDraftService view, TimeProvider time)
    : ICommandHandler<IdentitySaveCommand, AppResult<DraftView>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<DraftView>> HandleAsync(IdentitySaveCommand request, CancellationToken ct)
    {
        var stored = await drafts.GetAsync(ct);
        if (stored is null)
            return AppResult<DraftView>.Fail(BrandErrors.NotFound("Brand draft"));

        var next = stored.ToDraft() with { Identity = Normalize(request.Identity) };
        var saved = await drafts.SaveAsync(
            next.ToEntity(request.ExpectedRevision + 1, time.GetUtcNow(), request.Actor), request.ExpectedRevision, "Identity edited", ct);
        if (saved is Result<DraftEntity>.Failure conflict)
            return AppResult<DraftView>.Fail(conflict.Error);
        return (await view.GetViewAsync(ct)).ToAppResult();
    }

    /// <summary>Trims every field and fills the ones left blank.</summary>
    private static BrandIdentity Normalize(BrandIdentity identity)
    {
        return identity with
        {
            Name = identity.Name.Trim(),
            SpellingRule = identity.SpellingRule.ToCleanText(),
            Descriptor = Normalize(identity.Descriptor),
            Tagline = Normalize(identity.Tagline),
            Location = Normalize(identity.Location),
            Palette = identity.Palette.Select(Normalize).ToList(),
            Typography = new BrandTypography(
                identity.Typography.Display.ToCleanText() ?? "Georgia", identity.Typography.Body.ToCleanText() ?? "Arial", identity.Typography.Notes.ToCleanText()),
            Links = identity.Links.Select(Normalize).ToList(),
            VoiceNotes = identity.VoiceNotes.ToCleanText(),
        };
    }

    private static LocalizedText Normalize(LocalizedText? text)
    {
        return new LocalizedText(text?.Uz.ToCleanText(), text?.Ru.ToCleanText(), text?.En.ToCleanText());
    }

    private static BrandColor Normalize(BrandColor color)
    {
        var key = color.Key.Trim().ToLowerInvariant();
        return new BrandColor(key, color.Name.ToCleanText() ?? key, color.Hex.ToLowerInvariant(), color.Role.ToCleanText() ?? "accent");
    }

    private static BrandLink Normalize(BrandLink link)
    {
        var key = link.Key.ToCleanText()?.ToLowerInvariant() ?? "link";
        // The escaped form: Uri.ToString() would store a space for %20.
        return new BrandLink(key, link.Label.ToCleanText() ?? key, link.Handle.ToCleanText(), new Uri(link.Url.Trim()).AbsoluteUri);
    }
}
