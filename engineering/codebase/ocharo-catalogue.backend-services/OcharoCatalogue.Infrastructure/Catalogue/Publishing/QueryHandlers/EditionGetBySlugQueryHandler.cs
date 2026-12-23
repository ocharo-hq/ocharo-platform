using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.QueryHandlers;

/// <summary>Handles <see cref="EditionGetBySlugQuery"/>.</summary>
public sealed class EditionGetBySlugQueryHandler(IDesignRepository designs)
    : IQueryHandler<EditionGetBySlugQuery, AppResult<PublishedEdition>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<PublishedEdition>> HandleAsync(EditionGetBySlugQuery request, CancellationToken ct)
    {
        if (request.Locale is not null && !CatalogueLocales.Supported(request.Locale))
        {
            return AppResult<PublishedEdition>.Fail(CatalogueErrors.Invalid("Choose a supported catalogue language."));
        }

        var published = await designs.PublishedLocalesAsync(request.Slug, ct);
        var available = CatalogueLocales.All.Where(published.Contains).ToArray();
        var record = request.Locale is { } locale
            ? await designs.PublishedAsync(
                request.Slug,
                locale,
                request.ReleaseId,
                ct)
            : await FindInOwnLanguageAsync(
                request,
                available,
                ct);
        if (record is null)
        {
            return AppResult<PublishedEdition>.Fail(CatalogueErrors.NotFound("Published catalogue"));
        }

        var release = CatalogueJson.Read<CataloguePreparedRelease>(record.Json);
        return AppResult<PublishedEdition>.Ok(PublishedEditionMapper.ToEdition(
            release,
            record.FirstPublishedAtUtc ?? record.PublishedAtUtc,
            available));
    }

    // A pinned release has one language; a catalogue in several answers in the one its design is written in.
    private async Task<CatalogueReleaseRecord?> FindInOwnLanguageAsync(
        EditionGetBySlugQuery request,
        IReadOnlyList<string> available,
        CancellationToken ct)
    {
        if (request.ReleaseId is { } releaseId)
        {
            return await designs.ReleaseAsync(releaseId, ct) is { } pinned
                ? await designs.PublishedAsync(
                    request.Slug,
                    pinned.Locale,
                    releaseId,
                    ct)
                : null;
        }

        if (available.Count == 0)
        {
            return null;
        }

        var first = await designs.PublishedAsync(
            request.Slug,
            available[0],
            null,
            ct);
        if (first is null || available.Count == 1)
        {
            return first;
        }

        var design = await designs.GetAsync(first.DesignId, ct);
        return design is not null && design.Locale != first.Locale && available.Contains(design.Locale)
            ? await designs.PublishedAsync(
                request.Slug,
                design.Locale,
                null,
                ct)
            : first;
    }
}
