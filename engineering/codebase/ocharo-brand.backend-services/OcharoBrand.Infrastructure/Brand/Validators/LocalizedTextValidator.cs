using FluentValidation;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Infrastructure.Brand.Validators.Extensions;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates a text in the three brand languages.</summary>
public sealed class LocalizedTextValidator : AbstractValidator<LocalizedText>
{
    /// <summary>Initializes the rules.</summary>
    public LocalizedTextValidator()
    {
        RuleFor(text => text.Uz)
            .MaximumTextLength(BrandIdentityConstants.MaxLocalizedTextLength);

        RuleFor(text => text.Ru)
            .MaximumTextLength(BrandIdentityConstants.MaxLocalizedTextLength);

        RuleFor(text => text.En)
            .MaximumTextLength(BrandIdentityConstants.MaxLocalizedTextLength);
    }
}
