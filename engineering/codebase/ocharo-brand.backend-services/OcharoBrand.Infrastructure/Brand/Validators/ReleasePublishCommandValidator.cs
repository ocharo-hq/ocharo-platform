using FluentValidation;
using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Infrastructure.Brand.Validators.Extensions;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates <see cref="ReleasePublishCommand"/>.</summary>
public sealed class ReleasePublishCommandValidator : AbstractValidator<ReleasePublishCommand>
{
    /// <summary>Initializes the rules.</summary>
    public ReleasePublishCommandValidator()
    {
        RuleFor(command => command.Note)
            .MaximumTextLength(ReleaseConstants.MaxNoteLength);
    }
}
