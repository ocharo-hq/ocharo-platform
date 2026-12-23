using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Importing.Models;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Options;
using OcharoCatalogue.Infrastructure.Catalogue.Importing.Enums;
using OcharoCatalogue.Infrastructure.Catalogue.Importing.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Importing.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Products.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Settings.FoundationServices;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Importing.FoundationServices;

/// <summary>Provides the import of the workspace records, <c>{id}/och-{id}.json</c>, with their images.</summary>
/// <remarks>Read-only against the source; a record that cannot be imported is a warning, never a stop.</remarks>
public sealed class WorkspaceImportService(
    ICatalogueRepository repository,
    ProductSaveService products,
    IMediaStore media,
    CatalogueSettingsService settings,
    IOptions<CatalogueOptions> options,
    TimeProvider timeProvider)
{
    private const string FallbackGarmentType = "look";

    /// <summary>Imports the products of the configured source folder.</summary>
    /// <param name="input">What the import updates and brings.</param>
    /// <param name="ct">The token that cancels the import.</param>
    public async Task<AppResult<ImportReport>> ImportAsync(ImportInput input, CancellationToken ct)
    {
        var root = options.Value.SourceRoot;
        if (string.IsNullOrWhiteSpace(root))
        {
            var error = CatalogueErrors.Invalid("No source folder is configured (Catalogue:SourceRoot).");
            return AppResult<ImportReport>.Fail(error);
        }

        root = Path.GetFullPath(root);
        if (!Directory.Exists(root))
        {
            var error = CatalogueErrors.Missing("The source folder does not exist (Catalogue:SourceRoot).");
            return AppResult<ImportReport>.Fail(error);
        }

        var current = await settings.GetAsync(ct);
        var results = new List<ProductImportResult>();
        var warnings = new List<string>();
        var scanned = 0;
        foreach (var directory in Directory.EnumerateDirectories(root).Order(StringComparer.Ordinal))
        {
            var name = Path.GetFileName(directory);
            var file = Path.Combine(directory, $"och-{name}.json");
            if (!File.Exists(file))
            {
                continue;
            }

            scanned++;
            try
            {
                var source = await ReadAsync(
                    file,
                    Path.GetRelativePath(root, file),
                    input.IncludeReferenceImages,
                    ct);
                var result = await ImportProductAsync(
                    source,
                    input.UpdateExisting,
                    current,
                    ct);
                results.Add(result);
                warnings.AddRange(result.Notes.Select(note => $"{name}: {note}"));
            }
            catch (JsonException exception)
            {
                warnings.Add($"{name}: unreadable JSON ({exception.Message})");
            }
            catch (AppException exception)
            {
                warnings.Add($"{name}: not imported. {exception.Error.Message}");
            }
            catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
            {
                warnings.Add($"{name}: not imported. Its files could not be read.");
            }
        }

        var report = new ImportReport(
            root,
            scanned,
            results.Count(result => result.Status == ProductImportStatus.Created),
            results.Count(result => result.Status == ProductImportStatus.Updated),
            results.Count(result => result.Status == ProductImportStatus.Unchanged),
            results.Sum(result => result.ImagesStored),
            warnings);
        return AppResult<ImportReport>.Ok(report);
    }

    private static async Task<ImportSource> ReadAsync(
        string file,
        string relativePath,
        bool includeReferences,
        CancellationToken ct)
    {
        var bytes = await File.ReadAllBytesAsync(file, ct);
        var strict = new JsonDocumentOptions { AllowDuplicateProperties = false };
        if (JsonNode.Parse(bytes, documentOptions: strict) is not JsonObject json)
        {
            throw new JsonException("the record is not an object");
        }

        var directory = Path.GetDirectoryName(file)!;
        try
        {
            return new ImportSource(
                Path.GetFileName(directory),
                WorkspaceRecordMapper.ToInput(json, Path.GetFileName(directory)),
                WorkspaceRecordMapper.ToVerbatim(json),
                WorkspaceRecordMapper.ToImages(json, includeReferences),
                relativePath,
                Convert.ToHexStringLower(SHA256.HashData(bytes)),
                directory);
        }
        catch (InvalidOperationException exception)
        {
            // Text the parser accepts and .NET cannot hold, such as half a surrogate pair.
            throw new JsonException("the record has text that cannot be read", exception);
        }
    }

    private async Task<ProductImportResult> ImportProductAsync(
        ImportSource source,
        bool updateExisting,
        CatalogueSettings current,
        CancellationToken ct)
    {
        var record = await repository.FindProductAsync(source.Id, ct);
        var stored = record is null ? null : CatalogueJson.Read<ProductDocument>(record.Json);
        if (stored is not null && (!updateExisting || stored.Source?.Sha256 == source.Sha256))
        {
            return new ProductImportResult(
                ProductImportStatus.Unchanged,
                0,
                []);
        }

        var notes = new List<string>();
        var input = source.Input with
        {
            GarmentType = GarmentType(
                source.Input.GarmentType,
                stored,
                current,
                notes),
        };
        input = stored is null ? Placed(input, current) : Kept(input, stored);
        var origin = new ProductSource(
            "workspace-json",
            source.RelativePath,
            source.Sha256,
            timeProvider.GetUtcNow());

        // The record's own prices pass as the stored ones, since older records hold bands no new sheet may use.
        var parts = new ProductCurrentParts(
            [],
            source.Verbatim,
            origin,
            stored?.Locales,
            input.Pricing,
            stored?.Issues);

        // Checked as a draft first, so a refused record leaves no image behind.
        ProductInputNormalizer.RequireFreeId(source.Id);
        ProductInputNormalizer.ToDocument(
            input with { Status = ProductStatus.Draft },
            source.Id,
            current,
            parts);
        var images = await StoreImagesAsync(
            source,
            notes,
            ct);
        if (stored is null && images.Count > 0 && input is { Pricing: not null, Locales.Uz.Name: not null })
        {
            input = input with { Status = ProductStatus.Active };
        }

        var kept = stored?.Media ?? [];
        var merged = Merged(images, kept);
        ProductInputNormalizer.RequireImageCount(merged.Count, kept.Count);
        var document = ProductInputNormalizer.ToDocument(
            input,
            source.Id,
            current,
            parts with { Media = merged });
        if (record is null)
        {
            await products.CreateAsync(
                document,
                "Imported from workspace",
                ct);
            return new ProductImportResult(
                ProductImportStatus.Created,
                images.Count,
                notes);
        }

        await products.UpdateAsync(
            record,
            document,
            record.Revision,
            "Re-imported from workspace",
            ct);
        notes.AddRange(CatalogueLocales.All
            .Where(code => stored!.Locales.For(code).Status == LocaleStatus.Approved
                && document.Locales.For(code).Status == LocaleStatus.Draft)
            .Select(code => $"{code} copy is a draft again; review and approve it"));
        return new ProductImportResult(
            ProductImportStatus.Updated,
            images.Count,
            notes);
    }

    private static string GarmentType(
        string named,
        ProductDocument? stored,
        CatalogueSettings current,
        List<string> notes)
    {
        var offered = current.GarmentTypes.Select(garment => garment.Key).ToHashSet(StringComparer.Ordinal);
        if (offered.Contains(named))
        {
            return named;
        }

        var label = named.Length == 0 ? "none" : named;
        var fallback = new[] { stored?.GarmentType, FallbackGarmentType }
            .FirstOrDefault(type => type is not null && offered.Contains(type));
        if (fallback is null)
        {
            throw CatalogueErrors.Invalid(
                $"Garment type '{label}' is not in settings. Add it there, then import again.").ToException();
        }

        notes.Add($"garment type '{label}' not in settings; filed as {fallback}");
        return fallback;
    }

    // Families follow the settings' order, a hundred places apart.
    private static ProductInput Placed(ProductInput input, CatalogueSettings current)
    {
        var family = current.GarmentTypes.TakeWhile(garment => garment.Key != input.GarmentType).Count();
        return input with { SortOrder = (family * 100) + input.SortOrder };
    }

    // What the operator keeps in the catalogue and a record does not hold; the normalizer keeps added languages.
    private static ProductInput Kept(ProductInput input, ProductDocument stored)
    {
        // A size with pieces on hand stays offered, whichever sizes the record lists now.
        var held = (stored.Stock ?? new Dictionary<string, int>())
            .Where(entry => entry.Value > 0)
            .Select(entry => entry.Key);
        var sizes = (input.Sizes ?? []).Union(held, StringComparer.Ordinal).ToList();
        var added = stored.Issues
            .Where(issue => !issue.Id.StartsWith(WorkspaceRecordMapper.IssuePrefix, StringComparison.Ordinal));
        return input with
        {
            Status = stored.Status,
            SortOrder = stored.SortOrder,
            Tags = stored.Tags,
            Notes = stored.Notes,
            Sizes = sizes,
            Stock = stored.Stock?.Where(entry => sizes.Contains(entry.Key)).ToDictionary(StringComparer.Ordinal),
            MadeToOrder = stored.MadeToOrder,
            Issues = [.. input.Issues ?? [], .. added],
        };
    }

    // New images lead, as the record orders them; a stored one keeps its place, role, group, alt text and switch.
    private static IReadOnlyList<ProductMedia> Merged(
        IReadOnlyList<ProductMedia> images,
        IReadOnlyList<ProductMedia> stored)
    {
        var paths = images.ToDictionary(
            image => image.Sha256,
            image => image.SourcePath,
            StringComparer.Ordinal);
        return
        [
            .. images.Where(image => stored.All(kept => kept.Sha256 != image.Sha256)),
            .. stored.Select(kept => kept with { SourcePath = paths.GetValueOrDefault(kept.Sha256, kept.SourcePath) }),
        ];
    }

    private async Task<IReadOnlyList<ProductMedia>> StoreImagesAsync(
        ImportSource source,
        List<string> notes,
        CancellationToken ct)
    {
        var images = new List<ProductMedia>();
        foreach (var (path, role) in source.Images)
        {
            if (Located(source.Directory, path) is not { } full)
            {
                notes.Add($"missing image {path}");
                continue;
            }

            if (Path.GetExtension(full).ToLowerInvariant() is not (".png" or ".jpg" or ".jpeg" or ".webp"))
            {
                continue;
            }

            try
            {
                var record = await media.StoreAsync(await File.ReadAllBytesAsync(full, ct), ct);
                if (images.Any(image => image.Sha256 == record.Sha256))
                {
                    continue;
                }

                images.Add(new ProductMedia(
                    record.Sha256[..12],
                    role,
                    Path.GetFileName(full),
                    record.ContentType,
                    record.ByteLength,
                    record.Sha256,
                    record.Width,
                    record.Height,
                    MediaPreview.Exists(record),
                    null,
                    path));
            }
            catch (AppException exception) when (exception.Error.Type is AppErrorType.PayloadTooLarge
                or AppErrorType.UnsupportedMediaType
                or AppErrorType.Validation)
            {
                notes.Add($"image {path} left out. {exception.Error.Message}");
            }
        }

        return images;
    }

    // Null for a path outside the record's folder too, so a record cannot reach other files.
    private static string? Located(string directory, string path)
    {
        if (path.Contains('\0'))
        {
            return null;
        }

        var full = Path.GetFullPath(Path.Combine(directory, path));
        var inside = full.StartsWith(directory + Path.DirectorySeparatorChar, StringComparison.Ordinal);
        return inside && File.Exists(full) ? full : null;
    }
}
