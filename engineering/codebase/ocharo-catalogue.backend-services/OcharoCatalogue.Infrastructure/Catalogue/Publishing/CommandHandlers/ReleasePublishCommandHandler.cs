using Microsoft.Extensions.Logging;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Publishing.Commands;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.CommandHandlers;

/// <summary>Handles <see cref="ReleasePublishCommand"/>.</summary>
public sealed partial class ReleasePublishCommandHandler(
    IDesignRepository designs,
    MediaVerificationService media,
    TimeProvider timeProvider,
    ILogger<ReleasePublishCommandHandler> logger)
    : ICommandHandler<ReleasePublishCommand, AppResult<CatalogueReleaseSummary>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<CatalogueReleaseSummary>> HandleAsync(
        ReleasePublishCommand request,
        CancellationToken ct)
    {
        var record = await designs.ReleaseAsync(request.ReleaseId, ct);
        if (record is null || record.DesignId != request.DesignId)
        {
            return AppResult<CatalogueReleaseSummary>.Fail(CatalogueErrors.NotFound("Prepared release"));
        }

        var release = CatalogueJson.Read<CataloguePreparedRelease>(record.Json);
        var images = release.Products.SelectMany(product => product.Images).Select(image => image.Sha256);
        var error = await media.VerifyAsync(images, ct) ?? await media.VerifyArtifactsAsync(release.Assets.Values, ct);
        if (error is not null)
        {
            return AppResult<CatalogueReleaseSummary>.Fail(error);
        }

        var published = await designs.PublishAsync(
            request.DesignId,
            request.ReleaseId,
            request.ExpectedRevision,
            timeProvider.GetUtcNow(),
            ct);
        LogReleasePublished(
            published.Id,
            published.DesignId,
            published.Locale);

        // Published just now, it is the current one, and nothing it was prepared from had changed.
        return AppResult<CatalogueReleaseSummary>.Ok(ReleaseSummaries.ToSummary(
            published,
            true,
            false));
    }

    [LoggerMessage(EventId = 8287, Level = LogLevel.Information,
        Message = "Release {ReleaseId} of design {DesignId} published in language {Locale}")]
    private partial void LogReleasePublished(
        Guid releaseId,
        Guid designId,
        string locale);
}
