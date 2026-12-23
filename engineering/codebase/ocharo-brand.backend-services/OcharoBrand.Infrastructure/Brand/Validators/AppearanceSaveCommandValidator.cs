using System.Text.RegularExpressions;
using FluentValidation;
using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Infrastructure.Brand.Extensions;
using OcharoBrand.Infrastructure.Brand.Validators.Extensions;

namespace OcharoBrand.Infrastructure.Brand.Validators;

/// <summary>Validates <see cref="AppearanceSaveCommand"/>.</summary>
public sealed class AppearanceSaveCommandValidator : AbstractValidator<AppearanceSaveCommand>
{
    /// <summary>Initializes the rules.</summary>
    public AppearanceSaveCommandValidator()
    {
        RuleFor(command => command.ExpectedRevision)
            .NotNull()
            .When(command => command.Id.ToCleanText() is not null)
            .WithMessage("Name the revision the edit started from.");

        RuleFor(command => command.Name)
            .NotEmpty()
            .WithMessage("An appearance needs a name.")
            .MaximumTextLength(AppearanceConstants.MaxNameLength);

        RuleFor(command => command.EndsAt)
            .GreaterThan(command => command.StartsAt)
            .WithMessage("The end must be after the start.");

        RuleFor(command => command.EndsAt)
            .Must((command, endsAt) => endsAt - command.StartsAt <= TimeSpan.FromDays(AppearanceConstants.MaxWindowDays))
            .WithMessage("Keep an appearance to three months or less.");

        RuleFor(command => command.AccentHex)
            .Must(hex => string.IsNullOrEmpty(hex) || Regex.IsMatch(hex, BrandFormatConstants.HexColorPattern))
            .WithMessage("Accent colour must be #RRGGBB.");

        RuleFor(command => command.LinkLabel)
            .MaximumTextLength(AppearanceConstants.MaxLinkLabelLength);

        RuleFor(command => command.LinkUrl)
            .MaximumTextLength(AppearanceConstants.MaxLinkUrlLength)
            .Must(url => url.ToCleanText() is not { } address
                || (Uri.TryCreate(address, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps))
            .WithMessage("The event link must be a full https:// address.");

        RuleFor(command => command.LinkUrl)
            .Must((command, url) => (url.ToCleanText() is null) == (command.LinkLabel.ToCleanText() is null))
            .WithMessage("An event link needs both a label and an address.");

        RuleFor(command => command.Overrides)
            .Must((command, overrides) => (overrides ?? new Dictionary<string, string>()).Values.Any(id => !string.IsNullOrWhiteSpace(id))
                || command.AccentHex.ToCleanText() is not null || command.LinkUrl.ToCleanText() is not null)
            .WithMessage("Choose a logo override, an accent colour or an event link.");

        RuleFor(command => command.Note)
            .MaximumTextLength(AppearanceConstants.MaxNoteLength);
    }
}
