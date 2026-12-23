using FluentValidation;
using OcharoBrand.Application.Brand.Commands;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates <see cref="LogoStatusSetCommand"/>.</summary>
public sealed class LogoStatusSetCommandValidator : AbstractValidator<LogoStatusSetCommand>
{
    /// <summary>Initializes the rules.</summary>
    public LogoStatusSetCommandValidator()
    {
        RuleFor(command => command.Status)
            .IsInEnum()
            .WithMessage("Unknown logo status.");
    }
}
