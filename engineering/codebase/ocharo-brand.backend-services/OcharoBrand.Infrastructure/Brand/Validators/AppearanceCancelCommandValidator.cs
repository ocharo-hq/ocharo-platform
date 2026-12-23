using FluentValidation;
using OcharoBrand.Application.Brand.Commands;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates <see cref="AppearanceCancelCommand"/>.</summary>
public sealed class AppearanceCancelCommandValidator : AbstractValidator<AppearanceCancelCommand>
{
    /// <summary>Initializes the rules.</summary>
    public AppearanceCancelCommandValidator()
    {
        RuleFor(command => command.ExpectedRevision)
            .NotNull()
            .WithMessage("Name the revision the cancel started from.");
    }
}
