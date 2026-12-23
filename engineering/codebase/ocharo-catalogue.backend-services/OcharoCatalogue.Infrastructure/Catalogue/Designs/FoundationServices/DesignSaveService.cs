using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Validators;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Designs.FoundationServices;

/// <summary>Provides the save of a catalogue design as a new revision, on existing products and images.</summary>
public sealed class DesignSaveService(
    IDesignRepository designs,
    ICatalogueRepository products,
    TimeProvider timeProvider)
{
    /// <summary>
    /// Saves <paramref name="input"/> as a new design when <paramref name="id"/> is null, else over it.
    /// </summary>
    /// <param name="id">The design to replace; null for a new one.</param>
    /// <param name="input">The design fields.</param>
    /// <param name="ct">The token that cancels the write.</param>
    public async Task<AppResult<CatalogueDesignDetail>> SaveAsync(
        Guid? id,
        CatalogueDesignInput input,
        CancellationToken ct)
    {
        if (id is { } existing && await RevisionProblemAsync(
            existing,
            input.ExpectedRevision,
            ct) is { } stale)
        {
            return AppResult<CatalogueDesignDetail>.Fail(stale);
        }

        var snapshot = CatalogueDesignValidator.Validate(input);
        var definition = CatalogueDefinitionMapper.ToDefinition(snapshot);
        var productIds = await products.GetProductIdsAsync(null, ct);
        if (DesignReferenceMapper.ToProductIds(snapshot).Except(productIds, StringComparer.Ordinal).Any())
        {
            var error = CatalogueErrors.Invalid("Catalogue pages must reference existing products.");
            return AppResult<CatalogueDesignDetail>.Fail(error);
        }

        if (!await AreProductImagesAsync(DesignReferenceMapper.ToImageHashes(snapshot), ct))
        {
            var error = CatalogueErrors.Invalid("Catalogue images must belong to the product media library.");
            return AppResult<CatalogueDesignDetail>.Fail(error);
        }

        var now = timeProvider.GetUtcNow();
        var record = new CatalogueDesignRecord
        {
            Id = id ?? Guid.CreateVersion7(),
            Title = input.Title.Trim(),
            Slug = definition.Slug,
            Locale = snapshot.GetProperty("locale").GetString()!,
            Json = snapshot.GetRawText(),
            CreatedAtUtc = now,
            UpdatedAtUtc = now,
        };
        var saved = await designs.SaveAsync(
            record,
            id is null ? null : input.ExpectedRevision,
            ct);
        return AppResult<CatalogueDesignDetail>.Ok(DesignProjections.ToDetail(saved));
    }

    // Before the content is judged: it was right for the design the caller read, not for the one saved since.
    private async Task<AppError?> RevisionProblemAsync(
        Guid id,
        int? expected,
        CancellationToken ct)
    {
        if (expected is null)
        {
            return CatalogueErrors.Invalid("Send the catalogue revision you edited.");
        }

        return await designs.GetAsync(id, ct) switch
        {
            null => CatalogueErrors.NotFound("Catalogue design"),
            { Archived: true } => CatalogueErrors.ArchivedDesign(),
            { Revision: var revision } when revision != expected => CatalogueErrors.StaleDesign(),
            _ => null,
        };
    }

    private async Task<bool> AreProductImagesAsync(IReadOnlyList<string> hashes, CancellationToken ct)
    {
        if (hashes.Count == 0)
        {
            return true;
        }

        var stored = await products.GetKnownMediaHashesAsync(hashes, ct);
        var owned = await products.GetProductMediaHashesAsync(hashes, ct);
        return hashes.All(hash => stored.Contains(hash) && owned.Contains(hash));
    }
}
