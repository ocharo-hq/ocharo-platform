using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Queries;
using OcharoBrand.Infrastructure.Brand.Extensions;
using OcharoBrand.Infrastructure.Brand.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.QueryHandlers;

/// <summary>Handles <see cref="TokensCssGetQuery"/>: the latest palette and type stacks as CSS variables.</summary>
/// <remarks>Every app links the sheet, so no free text enters it, and a font family is quoted.</remarks>
public sealed class TokensCssGetQueryHandler(PublicBrandService kit) : IQueryHandler<TokensCssGetQuery, AppResult<string>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<string>> HandleAsync(TokensCssGetQuery request, CancellationToken ct)
    {
        if (await kit.GetSnapshotAsync(ct) is not { } snapshot)
            return AppResult<string>.Fail(BrandErrors.NotFound("Published brand"));

        var css = new StringBuilder();
        css.Append(CultureInfo.InvariantCulture, $"/* Ocharo brand tokens · release {snapshot.Release.Version} */\n:root {{\n");
        foreach (var color in snapshot.Palette)
            css.Append(CultureInfo.InvariantCulture, $"  --ocharo-{color.Key}: {color.Hex};\n");
        css.Append(CultureInfo.InvariantCulture, $"  --ocharo-font-display: {Stack(snapshot.Release.Identity.Typography.Display, "Georgia, serif")};\n");
        css.Append(CultureInfo.InvariantCulture, $"  --ocharo-font-body: {Stack(snapshot.Release.Identity.Typography.Body, "Arial, sans-serif")};\n");
        css.Append("}\n");
        return AppResult<string>.Ok(css.ToString());
    }

    /// <summary>The brand's family before the web-safe ones; an older release's list keeps its first family.</summary>
    private static string Stack(string? font, string fallback)
    {
        var family = font?.Split(',')[0].Trim(' ', '"', '\'').ToCleanText();
        return family is not null && Regex.IsMatch(family, BrandFormatConstants.FontFamilyPattern) ? $"\"{family}\", {fallback}" : fallback;
    }
}
