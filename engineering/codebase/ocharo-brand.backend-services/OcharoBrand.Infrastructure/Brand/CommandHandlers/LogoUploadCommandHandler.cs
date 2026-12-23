using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Application.Brand.Services;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Enums;
using OcharoBrand.Infrastructure.Brand.Extensions;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.CommandHandlers;

/// <summary>Handles <see cref="LogoUploadCommand"/>.</summary>
public sealed class LogoUploadCommandHandler(ILogoVersionRepository logoVersions, IMediaStore media, TimeProvider time)
    : ICommandHandler<LogoUploadCommand, AppResult<LogoVersionModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<LogoVersionModel>> HandleAsync(LogoUploadCommand request, CancellationToken ct)
    {
        if ((await media.StoreAsync(request.Bytes, ct)).IsFailure(out var refused, out var stored))
            return AppResult<LogoVersionModel>.Fail(refused);
        // The same file uploaded to the same slot again is the version it already is.
        if (await logoVersions.GetByFileAsync(request.Slot, stored.Sha256, ct) is { } existing)
            return AppResult<LogoVersionModel>.Ok(existing.ToModel());

        var now = time.GetUtcNow();
        var version = new LogoVersion(Guid.NewGuid().ToString("N")[..12], request.Slot, stored.Sha256, SafeName(request.FileName), stored.ContentType,
            stored.ByteLength, stored.Width, stored.Height,
            // A file in WoD Files always has its preview: Files makes it as a variant.
            stored.PreviewPath is not null || stored.FileId is not null, request.Status.ToDocument(), request.Note.ToCleanText(), request.SourcePath, now);
        var entity = version.ToEntity(request.Status == LogoStatus.Approved ? now : null, approvedBy: null);
        await logoVersions.CreateAsync(entity, ct);
        return AppResult<LogoVersionModel>.Ok(entity.ToModel());
    }

    /// <summary>The file name without any folder, or a plain one when nothing usable is left.</summary>
    private static string SafeName(string fileName)
    {
        var name = Path.GetFileName(fileName.Replace('\\', '/'));
        return string.IsNullOrWhiteSpace(name) || name.Length > LogoConstants.MaxFileNameLength ? LogoConstants.FallbackFileName : name;
    }
}
