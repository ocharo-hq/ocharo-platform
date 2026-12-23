using BrandWorkspace.Application.Files.Models;
using BrandWorkspace.Application.Preparation.Models;
using BrandWorkspace.Application.Preparation.Queries;
using BrandWorkspace.Application.Preparation.Repositories;
using BrandWorkspace.Infrastructure.Files.Services;
using BrandWorkspace.Infrastructure.Foundation.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Preparation.QueryHandlers;

/// <summary>Handles <see cref="PreparationThumbnailOpenQuery"/>.</summary>
public sealed class PreparationThumbnailOpenQueryHandler(IPreparationRepository repository, ThumbnailService thumbnails)
    : IQueryHandler<PreparationThumbnailOpenQuery, AppResult<StoredContent>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<StoredContent>> HandleAsync(
        PreparationThumbnailOpenQuery request,
        CancellationToken cancellationToken)
    {
        var organizationId = request.Access.OrganizationId;
        Result<PreparationMediaFile> found = await repository.GetMediaFileAsync(
            organizationId,
            request.MediaId,
            cancellationToken);
        if (found.IsFailure(out AppError? missing, out var media)) return AppResult<StoredContent>.Fail(missing);
        Result<StoredContent> opened = await thumbnails.OpenAsync(
            media.Asset.ContentType,
            media.FileId,
            async token => (await repository.GetMediaContentAsync(organizationId, request.MediaId, token))
                .Map(content => content.Bytes),
            cancellationToken);
        return opened.ToAppResult();
    }
}
