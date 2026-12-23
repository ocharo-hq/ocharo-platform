using System.Text.RegularExpressions;
using FluentValidation;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Infrastructure.Brand.Validators.Extensions;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates a palette colour.</summary>
public sealed class BrandColorValidator : AbstractValidator<BrandColor>
{
    /// <summary>Initializes the rules.</summary>
    public BrandColorValidator()
    {
        RuleFor(color => color.Key)
            .Must(key => Regex.IsMatch((key ?? "").Trim().ToLowerInvariant(), BrandFormatConstants.KeyPattern))
            .WithMessage(color => $"Colour key '{color.Key}' must be a short lowercase slug.")
            .MaximumTextLength(BrandIdentityConstants.MaxKeyLength);

        RuleFor(color => color.Hex)
            .Must(hex => Regex.IsMatch(hex ?? "", BrandFormatConstants.HexColorPattern))
            .WithMessage(color => $"Colour {color.Key} must be #RRGGBB.");

        RuleFor(color => color.Name)
            .MaximumTextLength(BrandIdentityConstants.MaxColorNameLength);

        RuleFor(color => color.Role)
            .MaximumTextLength(BrandIdentityConstants.MaxColorRoleLength);
    }
}
