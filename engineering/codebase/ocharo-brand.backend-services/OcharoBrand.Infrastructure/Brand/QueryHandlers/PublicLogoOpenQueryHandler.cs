using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Queries;
using OcharoBrand.Infrastructure.Brand.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.QueryHandlers;

/// <summary>Handles <see cref="PublicLogoOpenQuery"/>: the effective file for the slot right now, with the latest release.</summary>
public sealed class PublicLogoOpenQueryHandler(PublicBrandService kit, PublicMediaService media)
    : IQueryHandler<PublicLogoOpenQuery, AppResult<PublicLogoContent>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<PublicLogoContent>> HandleAsync(PublicLogoOpenQuery request, CancellationToken ct)
    {
        var snapshot = await kit.GetSnapshotAsync(ct);
        if (snapshot is null || !snapshot.Logos.TryGetValue(request.Slot, out var logo))
            return AppResult<PublicLogoContent>.Fail(BrandErrors.NotFound("Logo"));
        var opened = await media.OpenAsync(logo.Version.Sha256, request.Preview, ct);
        return opened.Match(
            content => AppResult<PublicLogoContent>.Ok(new PublicLogoContent(logo.Version, content, snapshot.Release.Version)),
            error => AppResult<PublicLogoContent>.Fail(error));
    }
}
