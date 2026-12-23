using FluentValidation;
using OcharoBrand.Application.Brand.Commands;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates <see cref="IdentitySaveCommand"/>.</summary>
public sealed class IdentitySaveCommandValidator : AbstractValidator<IdentitySaveCommand>
{
    /// <summary>Initializes the rules.</summary>
    public IdentitySaveCommandValidator()
    {
        RuleFor(command => command.Identity)
            .NotNull()
            .SetValidator(new BrandIdentityValidator());
    }
}
