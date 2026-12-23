using FluentValidation;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Infrastructure.Brand.Validators.Extensions;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates an official link.</summary>
public sealed class BrandLinkValidator : AbstractValidator<BrandLink>
{
    /// <summary>Initializes the rules.</summary>
    public BrandLinkValidator()
    {
        RuleFor(link => link.Url)
            .Must(url => Uri.TryCreate(url?.Trim(), UriKind.Absolute, out var uri) && uri.Scheme is ("https" or "tel" or "mailto"))
            .WithMessage(link => $"Link '{link.Label}' needs an https://, tel: or mailto: address.")
            .MaximumTextLength(BrandIdentityConstants.MaxLinkUrlLength);

        RuleFor(link => link.Key)
            .MaximumTextLength(BrandIdentityConstants.MaxKeyLength);

        RuleFor(link => link.Label)
            .MaximumTextLength(BrandIdentityConstants.MaxLinkLabelLength);

        RuleFor(link => link.Handle)
            .MaximumTextLength(BrandIdentityConstants.MaxLinkHandleLength);
    }
}
