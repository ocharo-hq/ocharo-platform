using FluentValidation;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Infrastructure.Brand.Validators.Extensions;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates an edited brand identity.</summary>
public sealed class BrandIdentityValidator : AbstractValidator<BrandIdentity>
{
    /// <summary>Initializes the rules.</summary>
    public BrandIdentityValidator()
    {
        RuleFor(identity => identity.Name)
            .NotEmpty()
            .WithMessage("The brand needs a name.")
            .MaximumTextLength(BrandIdentityConstants.MaxNameLength);

        RuleFor(identity => identity.SpellingRule)
            .MaximumTextLength(BrandIdentityConstants.MaxSpellingRuleLength);

        RuleFor(identity => identity.Descriptor)
            .SetValidator(new LocalizedTextValidator());

        RuleFor(identity => identity.Tagline)
            .SetValidator(new LocalizedTextValidator());

        RuleFor(identity => identity.Location)
            .SetValidator(new LocalizedTextValidator());

        RuleFor(identity => identity.Palette)
            .NotNull()
            .Must(palette => palette is null || palette.Count <= BrandIdentityConstants.MaxColorCount)
            .WithMessage($"Keep the palette to {BrandIdentityConstants.MaxColorCount} colours.")
            .Must(HasUniqueKeys)
            .WithMessage("Colour keys must be unique.");

        RuleForEach(identity => identity.Palette)
            .NotNull()
            .WithMessage("A colour is empty.")
            .SetValidator(new BrandColorValidator());

        RuleFor(identity => identity.Typography)
            .NotNull()
            .SetValidator(new BrandTypographyValidator());

        RuleFor(identity => identity.Links)
            .NotNull()
            .Must(links => links is null || links.Count <= BrandIdentityConstants.MaxLinkCount)
            .WithMessage($"Keep the links to {BrandIdentityConstants.MaxLinkCount}.");

        RuleForEach(identity => identity.Links)
            .NotNull()
            .WithMessage("A link is empty.")
            .SetValidator(new BrandLinkValidator());

        RuleFor(identity => identity.VoiceNotes)
            .MaximumTextLength(BrandIdentityConstants.MaxVoiceNotesLength);
    }

    private static bool HasUniqueKeys(IReadOnlyList<BrandColor>? palette)
    {
        var keys = (palette ?? []).Where(color => color?.Key is not null).Select(color => color.Key.Trim().ToLowerInvariant()).ToList();
        return keys.Distinct(StringComparer.Ordinal).Count() == keys.Count;
    }
}
