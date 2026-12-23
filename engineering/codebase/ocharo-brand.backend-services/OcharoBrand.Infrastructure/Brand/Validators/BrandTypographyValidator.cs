using FluentValidation;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Infrastructure.Brand.Validators.Extensions;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates the brand's fonts, whose names reach every app's stylesheet.</summary>
public sealed class BrandTypographyValidator : AbstractValidator<BrandTypography>
{
    /// <summary>Initializes the rules.</summary>
    public BrandTypographyValidator()
    {
        RuleFor(typography => typography.Display)
            .MaximumTextLength(BrandIdentityConstants.MaxFontFamilyLength)
            .FontFamily();

        RuleFor(typography => typography.Body)
            .MaximumTextLength(BrandIdentityConstants.MaxFontFamilyLength)
            .FontFamily();

        RuleFor(typography => typography.Notes)
            .MaximumTextLength(BrandIdentityConstants.MaxTypographyNotesLength);
    }
}
