using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Media.Models;
using OcharoCatalogue.Application.Catalogue.Media.Queries;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.QueryHandlers;

/// <summary>Handles <see cref="MediaContentGetQuery"/>.</summary>
public sealed class MediaContentGetQueryHandler(IMediaStore media)
    : IQueryHandler<MediaContentGetQuery, AppResult<MediaFile>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<MediaFile>> HandleAsync(MediaContentGetQuery request, CancellationToken ct)
    {
        return await media.ReadAsync(request.Sha256, ct) is { } file
            ? AppResult<MediaFile>.Ok(file)
            : AppResult<MediaFile>.Fail(CatalogueErrors.NotFound("Media"));
    }
}
