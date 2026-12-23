using FluentValidation;
using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Infrastructure.Brand.Validators.Extensions;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates <see cref="LogoUploadCommand"/>, before its file is stored anywhere.</summary>
public sealed class LogoUploadCommandValidator : AbstractValidator<LogoUploadCommand>
{
    /// <summary>Initializes the rules.</summary>
    public LogoUploadCommandValidator()
    {
        RuleFor(command => command.Slot)
            .Must(slot => LogoSlots.All.Contains(slot))
            .WithMessage(command => $"Unknown logo slot '{command.Slot}'.");

        RuleFor(command => command.Note)
            .MaximumTextLength(LogoConstants.MaxNoteLength);
    }
}
