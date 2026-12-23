using System.Text.RegularExpressions;
using OcharoCatalogue.Application.Catalogue.Collections.Models;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Collections.Mappers;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Collections.FoundationServices;

/// <summary>Provides the save of a named, ordered product selection (season lines, lookbooks, merchant sheets): a new
/// one
/// without an id, an existing one at the revision the caller edited.</summary>
public sealed class CollectionSaveService(ICatalogueRepository repository, TimeProvider timeProvider)
{
    /// <summary>
    /// Saves <paramref name="input"/> as a new collection when <paramref name="id"/> is null, else over it.
    /// </summary>
    /// <param name="id">The collection to replace; null for a new one.</param>
    /// <param name="input">The collection fields.</param>
    /// <param name="ct">The token that cancels the write.</param>
    public async Task<AppResult<CollectionDetail>> SaveAsync(
        string? id,
        CollectionInput input,
        CancellationToken ct)
    {
        var creating = id is null;
        if (!creating && await RevisionProblemAsync(
            id!,
            input.ExpectedRevision,
            ct) is { } stale)
        {
            return AppResult<CollectionDetail>.Fail(stale);
        }

        if (Problem(input) is { } problem)
        {
            return AppResult<CollectionDetail>.Fail(problem);
        }

        id ??= string.IsNullOrWhiteSpace(input.Id) ? Slugify(input.Names.Uz) : input.Id.Trim();
        if (IdProblem(id) is { } unusable)
        {
            return AppResult<CollectionDetail>.Fail(unusable);
        }

        var existing = await repository.FindCollectionAsync(id, ct);
        if (creating && existing is not null)
        {
            var error = CatalogueErrors.Conflict(
                $"Collection '{id}' already exists.",
                CatalogueProblemReasons.AlreadyExists);
            return AppResult<CollectionDetail>.Fail(error);
        }

        var known = (await repository.GetProductIdsAsync(null, ct)).ToHashSet(StringComparer.Ordinal);
        var productIds = input.ProductIds.Distinct().ToList();
        var unknown = productIds.Where(productId => !known.Contains(productId)).ToList();
        if (unknown.Count > 0)
        {
            return AppResult<CollectionDetail>.Fail(
                CatalogueErrors.Invalid($"Unknown products: {string.Join(", ", unknown)}."));
        }

        var document = new CollectionDocument
        {
            Id = id,
            Names = new CollectionNames(
                input.Names.Uz.Trim(),
                Trim(input.Names.Ru),
                Trim(input.Names.En)),
            Description = Trim(input.Description),
            ProductIds = productIds,
            IsPublished = input.IsPublished,
            SortOrder = input.SortOrder,
        };
        var record = new CollectionRecord
        {
            Id = id,
            SortOrder = input.SortOrder,
            Revision = (existing?.Revision ?? 0) + 1,
            UpdatedAt = timeProvider.GetUtcNow(),
            Json = CatalogueJson.Write(document),
        };
        var saved = await repository.SaveCollectionAsync(
            record,
            creating ? null : input.ExpectedRevision,
            ct);
        return AppResult<CollectionDetail>.Ok(CollectionDetails.ToDetail(saved));
    }

    // Before the content is judged: it was right for the collection the caller read, not for the one saved since.
    private async Task<AppError?> RevisionProblemAsync(
        string id,
        int? expected,
        CancellationToken ct)
    {
        if (IdProblem(id) is { } unusable)
        {
            return unusable;
        }

        if (expected is null)
        {
            return CatalogueErrors.Invalid("Send the revision you edited (expectedRevision).");
        }

        var existing = await repository.FindCollectionAsync(id, ct);
        if (existing is null)
        {
            return CatalogueErrors.NotFound("Collection");
        }

        return existing.Revision == expected ? null : CatalogueErrors.StaleCollection();
    }

    private static AppError? IdProblem(string id)
    {
        return CatalogueSlug.IsValid(id) && id.Length <= CatalogueBounds.MaximumIdLength
            ? null
            : CatalogueErrors.Invalid(
                $"Collection id must be a lowercase slug (max {CatalogueBounds.MaximumIdLength}).");
    }

    private static AppError? Problem(CollectionInput input)
    {
        if (string.IsNullOrWhiteSpace(input.Names?.Uz))
        {
            return CatalogueErrors.Invalid(
                $"A collection needs an Uzbek name (max {CatalogueBounds.MaximumNameLength}).");
        }

        string?[] names = [input.Names.Uz, input.Names.Ru, input.Names.En];
        if (names.Any(name => name?.Trim().Length > CatalogueBounds.MaximumNameLength))
        {
            return CatalogueErrors.Invalid(
                $"Collection names are at most {CatalogueBounds.MaximumNameLength} characters each.");
        }

        if (input.Description?.Trim().Length > CatalogueBounds.MaximumDescriptionLength)
        {
            return CatalogueErrors.Invalid(
                $"The description is longer than {CatalogueBounds.MaximumDescriptionLength} characters.");
        }

        if (input.SortOrder is < -CatalogueBounds.MaximumSortOrder or > CatalogueBounds.MaximumSortOrder)
        {
            return CatalogueErrors.Invalid(
                $"Sort order stays between -{CatalogueBounds.MaximumSortOrder} and "
                + $"{CatalogueBounds.MaximumSortOrder}.");
        }

        if (input.ProductIds.Any(productId => productId is null))
        {
            return CatalogueErrors.Invalid("productIds must be a list without null entries.");
        }

        return input.ProductIds.Distinct().Count() > CatalogueBounds.MaximumCollectionProducts
            ? CatalogueErrors.Invalid(
                $"A collection lists at most {CatalogueBounds.MaximumCollectionProducts} products.")
            : null;
    }

    private static string? Trim(string? value)
    {
        return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }

    private static string Slugify(string name)
    {
        var map = new Dictionary<char, string> { ['‘'] = "", ['’'] = "", ['\''] = "", ['ʻ'] = "", ['ʼ'] = "" };
        var chars = name.Trim().ToLowerInvariant().Select(character => Slugged(character, map));
        var slug = Regex.Replace(
                string.Concat(chars),
                "-+",
                "-")
            .Trim('-');
        if (slug.Length == 0)
        {
            return $"collection-{Guid.NewGuid():N}"[..20];
        }

        return slug[..Math.Min(slug.Length, CatalogueBounds.MaximumIdLength)].Trim('-');
    }

    private static string Slugged(char character, IReadOnlyDictionary<char, string> map)
    {
        if (map.TryGetValue(character, out var replacement))
        {
            return replacement;
        }

        return char.IsAsciiLetterOrDigit(character) ? character.ToString() : "-";
    }
}
