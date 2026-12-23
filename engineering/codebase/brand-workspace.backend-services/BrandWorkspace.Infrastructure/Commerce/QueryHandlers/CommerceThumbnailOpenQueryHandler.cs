using BrandWorkspace.Application.Commerce.Queries;
using BrandWorkspace.Application.Commerce.Repositories;
using BrandWorkspace.Application.Files.Models;
using BrandWorkspace.Application.Foundation.Errors;
using BrandWorkspace.Domain.Commerce.Models;
using BrandWorkspace.Infrastructure.Commerce.Services;
using BrandWorkspace.Infrastructure.Files.Services;
using BrandWorkspace.Infrastructure.Foundation.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Commerce.QueryHandlers;

/// <summary>Handles <see cref="CommerceThumbnailOpenQuery"/>.</summary>
public sealed class CommerceThumbnailOpenQueryHandler(
    ICommerceRepository repository,
    CommerceMediaFiles files,
    ThumbnailService thumbnails)
    : IQueryHandler<CommerceThumbnailOpenQuery, AppResult<StoredContent>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<StoredContent>> HandleAsync(
        CommerceThumbnailOpenQuery request,
        CancellationToken cancellationToken)
    {
        CommerceBlob? media = CommerceRules.Hash(request.Sha256)
            ? await repository.FindMediaAsync(
                request.Access.OrganizationId,
                request.BrandId,
                request.Sha256,
                cancellationToken)
            : null;
        if (media is null) return AppResult<StoredContent>.Fail(Missing());
        Result<StoredContent> opened = await thumbnails.OpenAsync(
            media.ContentType,
            media.FileId,
            async token => await files.ReadAsync(request.BrandId, request.Sha256, token) is { Bytes: { } bytes }
                ? Result<byte[]>.Ok(bytes)
                : Result<byte[]>.Fail(Missing()),
            cancellationToken);
        return opened.ToAppResult();
    }

    private static AppError Missing() => DeskErrors.NotFound("The media was not found.");
}
