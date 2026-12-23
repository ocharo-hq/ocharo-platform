using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Enums;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.CommandHandlers;

/// <summary>Handles <see cref="LogoStatusSetCommand"/>; the first approval holds until a return to draft.</summary>
public sealed class LogoStatusSetCommandHandler(ILogoVersionRepository logoVersions, TimeProvider time)
    : ICommandHandler<LogoStatusSetCommand, AppResult<LogoVersionModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<LogoVersionModel>> HandleAsync(LogoStatusSetCommand request, CancellationToken ct)
    {
        var stored = await logoVersions.GetByIdAsync(request.VersionId, ct);
        if (stored is null)
            return AppResult<LogoVersionModel>.Fail(BrandErrors.NotFound("Logo version"));
        var version = stored.ToLogoVersion();
        if (LogoStatusMapper.ToLogoStatus(version.Status) == request.Status)
            return AppResult<LogoVersionModel>.Ok(stored.ToModel());

        var approved = request.Status == LogoStatus.Approved;
        var updated = (version with { Status = request.Status.ToDocument() })
            .ToEntity(approved ? time.GetUtcNow() : null, approved ? request.Actor : null);
        await logoVersions.UpdateAsync(updated, ct);
        return AppResult<LogoVersionModel>.Ok(updated.ToModel());
    }
}
