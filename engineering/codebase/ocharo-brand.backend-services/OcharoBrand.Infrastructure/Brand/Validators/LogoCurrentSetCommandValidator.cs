using FluentValidation;
using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Domain.Brand;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates <see cref="LogoCurrentSetCommand"/>.</summary>
public sealed class LogoCurrentSetCommandValidator : AbstractValidator<LogoCurrentSetCommand>
{
    /// <summary>Initializes the rules.</summary>
    public LogoCurrentSetCommandValidator()
    {
        RuleFor(command => command.Slot)
            .Must(slot => LogoSlots.All.Contains(slot))
            .WithMessage(command => $"Unknown logo slot '{command.Slot}'.");

        RuleFor(command => command.VersionId)
            .NotEmpty()
            .WithMessage("Choose a logo version.");
    }
}
