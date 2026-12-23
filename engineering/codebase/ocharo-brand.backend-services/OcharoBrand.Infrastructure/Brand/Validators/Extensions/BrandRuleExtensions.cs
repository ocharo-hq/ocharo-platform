using System.Text.RegularExpressions;
using FluentValidation;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Infrastructure.Brand.Extensions;

namespace OcharoBrand.Infrastructure.Brand.Validators.Extensions;

/// <summary>Provides the rules several Brand validators share.</summary>
public static class BrandRuleExtensions
{
    /// <summary>Limits a text's length once trimmed, as it is stored.</summary>
    public static IRuleBuilderOptions<T, string?> MaximumTextLength<T>(this IRuleBuilder<T, string?> rule, int maximum)
    {
        return rule
            .Must(value => value.ToCleanText() is not { } text || text.Length <= maximum)
            .WithMessage($"Text is longer than {maximum} characters.");
    }

    /// <summary>Requires one font family name, or none.</summary>
    public static IRuleBuilderOptions<T, string?> FontFamily<T>(this IRuleBuilder<T, string?> rule)
    {
        return rule
            .Must(value => value.ToCleanText() is not { } family || Regex.IsMatch(family, BrandFormatConstants.FontFamilyPattern))
            .WithMessage("Name one font family, with letters, digits, spaces and hyphens only.");
    }
}
