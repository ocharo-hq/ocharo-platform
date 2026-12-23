using Microsoft.Extensions.Options;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Settings.Commands;
using OcharoCatalogue.Application.Catalogue.Settings.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Options;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Settings.CommandHandlers;

/// <summary>Handles <see cref="SettingsUpdateCommand"/>.</summary>
public sealed class SettingsUpdateCommandHandler(
    ICatalogueRepository repository,
    IOptions<CatalogueOptions> options)
    : ICommandHandler<SettingsUpdateCommand, AppResult<CatalogueSettingsDetail>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<CatalogueSettingsDetail>> HandleAsync(
        SettingsUpdateCommand request,
        CancellationToken ct)
    {
        if (NullEntryProblem(request.Settings) is { } missing)
        {
            return AppResult<CatalogueSettingsDetail>.Fail(missing);
        }

        var saved = await repository.FindSettingsAsync(ct);
        if ((saved?.Revision ?? 0) != request.ExpectedRevision)
        {
            return AppResult<CatalogueSettingsDetail>.Fail(CatalogueErrors.StaleSettings());
        }

        var normalized = Normalize(request.Settings);
        if (Problem(normalized) is { } problem)
        {
            return AppResult<CatalogueSettingsDetail>.Fail(problem);
        }

        var record = new SettingsRecord
        {
            Id = CatalogueKeys.SettingsId,
            Revision = request.ExpectedRevision + 1,
            Json = CatalogueJson.Write(normalized),
        };
        saved = await repository.SaveSettingsAsync(
            record,
            request.ExpectedRevision == 0 ? null : request.ExpectedRevision,
            ct);
        var detail = new CatalogueSettingsDetail(
            normalized,
            saved.Revision,
            CataloguePerson.From(
                saved.SavedBySubject,
                saved.SavedByName,
                saved.SavedByRevision,
                saved.Revision),
            options.Value.SourceRoot);
        return AppResult<CatalogueSettingsDetail>.Ok(detail);
    }

    // A JSON null reaches the lists and their entries despite the non-null types.
    private static AppError? NullEntryProblem(CatalogueSettings settings)
    {
        (string Field, IEnumerable<object?>? Entries)[] lists =
        [
            ("garmentTypes", settings.GarmentTypes),
            ("sizePreset", settings.SizePreset),
            ("contactLines", settings.ContactLines),
        ];
        foreach (var (field, entries) in lists)
        {
            if (entries is null || entries.Any(entry => entry is null))
            {
                return CatalogueErrors.Invalid($"{field} must be a list without null entries.");
            }
        }

        return null;
    }

    // Trims and drops blank entries only; text over a bound is refused, never cut. Keys stay as sent.
    private static CatalogueSettings Normalize(CatalogueSettings settings)
    {
        return settings with
        {
            BrandName = settings.BrandName?.Trim() ?? string.Empty,
            GarmentTypes = settings.GarmentTypes
                .Select(type => new GarmentTypeDefinition(
                    type.Key ?? string.Empty,
                    type.Uz?.Trim() ?? string.Empty,
                    type.Ru?.Trim() ?? string.Empty,
                    type.En?.Trim() ?? string.Empty))
                .ToList(),
            SizePreset = settings.SizePreset
                .Select(size => size.Trim())
                .Where(size => size.Length > 0)
                .Distinct()
                .ToList(),
            ContactLines = settings.ContactLines
                .Select(line => line.Trim())
                .Where(line => line.Length > 0)
                .ToList(),
            PriceNote = string.IsNullOrWhiteSpace(settings.PriceNote) ? null : settings.PriceNote.Trim(),
        };
    }

    private static AppError? Problem(CatalogueSettings settings)
    {
        if (settings.BrandName.Length is 0 or > CatalogueBounds.MaximumBrandNameLength)
        {
            return CatalogueErrors.Invalid($"Brand name is required (max {CatalogueBounds.MaximumBrandNameLength}).");
        }

        if (settings.Currency != "UZS")
        {
            return CatalogueErrors.Invalid("Only UZS pricing is supported in this version.");
        }

        if (settings.PriceNote?.Length > CatalogueBounds.MaximumTextLength)
        {
            return CatalogueErrors.Invalid(
                $"The price note is longer than {CatalogueBounds.MaximumTextLength} characters.");
        }

        return GarmentTypesProblem(settings.GarmentTypes)
            ?? SizePresetProblem(settings.SizePreset)
            ?? ContactLinesProblem(settings.ContactLines);
    }

    private static AppError? GarmentTypesProblem(IReadOnlyList<GarmentTypeDefinition> types)
    {
        if (types.Count == 0)
        {
            return CatalogueErrors.Invalid("Keep at least one garment type.");
        }

        if (types.Count > CatalogueBounds.MaximumGarmentTypes)
        {
            return CatalogueErrors.Invalid($"Keep at most {CatalogueBounds.MaximumGarmentTypes} garment types.");
        }

        if (types.Select(garment => garment.Key).Distinct().Count() != types.Count)
        {
            return CatalogueErrors.Invalid("Garment type keys must be unique.");
        }

        foreach (var type in types)
        {
            if (!CatalogueSlug.IsValid(type.Key) || type.Key.Length > CatalogueBounds.MaximumGarmentKeyLength)
            {
                return CatalogueErrors.Invalid(
                    $"Garment key '{type.Key}' must be a lowercase slug "
                    + $"(max {CatalogueBounds.MaximumGarmentKeyLength}).");
            }

            if (type.Uz.Length == 0)
            {
                return CatalogueErrors.Invalid($"Garment '{type.Key}' needs an Uzbek name.");
            }

            string[] names = [type.Uz, type.Ru, type.En];
            if (names.Any(name => name.Length > CatalogueBounds.MaximumNameLength))
            {
                return CatalogueErrors.Invalid(
                    $"Garment '{type.Key}' has a name longer than {CatalogueBounds.MaximumNameLength} characters.");
            }
        }

        return null;
    }

    private static AppError? SizePresetProblem(IReadOnlyList<string> sizes)
    {
        if (sizes.FirstOrDefault(size => size.Length > CatalogueBounds.MaximumSizeLength) is { } size)
        {
            return CatalogueErrors.Invalid(
                $"Size '{size}' in the size preset is longer than {CatalogueBounds.MaximumSizeLength} characters.");
        }

        return sizes.Count > CatalogueBounds.MaximumCodes
            ? CatalogueErrors.Invalid($"The size preset holds at most {CatalogueBounds.MaximumCodes} sizes.")
            : null;
    }

    private static AppError? ContactLinesProblem(IReadOnlyList<string> lines)
    {
        if (lines.Count > CatalogueBounds.MaximumContactLines)
        {
            return CatalogueErrors.Invalid($"Keep at most {CatalogueBounds.MaximumContactLines} contact lines.");
        }

        for (var index = 0; index < lines.Count; index++)
        {
            if (lines[index].Length > CatalogueBounds.MaximumContactLineLength)
            {
                return CatalogueErrors.Invalid(
                    $"Contact line {index + 1} is longer than {CatalogueBounds.MaximumContactLineLength} characters.");
            }
        }

        return null;
    }
}
