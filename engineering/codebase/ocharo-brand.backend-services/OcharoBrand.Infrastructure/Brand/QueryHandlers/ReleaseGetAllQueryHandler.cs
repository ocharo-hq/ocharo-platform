using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Queries;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Infrastructure.Brand.FoundationServices;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.QueryHandlers;

/// <summary>Handles <see cref="ReleaseGetAllQuery"/>; each release lists what it changed from the one before.</summary>
public sealed class ReleaseGetAllQueryHandler(IReleaseRepository releases)
    : IQueryHandler<ReleaseGetAllQuery, AppResult<IReadOnlyList<ReleaseSummary>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<ReleaseSummary>>> HandleAsync(ReleaseGetAllQuery request, CancellationToken ct)
    {
        // One more than the page, so its oldest release is compared with the one before it.
        var rows = await releases.GetPageAsync(request.Before, BrandHistoryConstants.PageSize + 1, ct);
        var documents = rows.Select(row => row.ToRelease()).ToList();
        var summaries = rows.Take(BrandHistoryConstants.PageSize).Select((row, index) => new ReleaseSummary(
            row.Version, row.PublishedAt, BrandDocumentMapper.ToActor(row.PublishedBySubject, row.PublishedByName), documents[index].Note,
            index + 1 < documents.Count ? Changes(documents[index + 1], documents[index]) : [ReleaseConstants.FirstReleaseChange])).ToList();
        return AppResult<IReadOnlyList<ReleaseSummary>>.Ok(summaries);
    }

    private static List<string> Changes(BrandRelease previous, BrandRelease release)
    {
        var draft = new BrandDraft { Identity = release.Identity, CurrentLogos = release.Logos.ToDictionary(slot => slot.Key, slot => slot.Value.Id) };
        return BrandDraftService.Differences(previous, draft, release.Logos.Values.ToList());
    }
}
