using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Domain.Brand.Enums;
using OcharoBrand.Infrastructure.Brand.Caching;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.CommandHandlers;

/// <summary>Handles <see cref="AppearanceCancelCommand"/>.</summary>
public sealed class AppearanceCancelCommandHandler(IAppearanceRepository appearances, PublicKitCache kit, TimeProvider time)
    : ICommandHandler<AppearanceCancelCommand, AppResult<AppearanceModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<AppearanceModel>> HandleAsync(AppearanceCancelCommand request, CancellationToken ct)
    {
        var stored = await appearances.GetByIdAsync(request.Id, ct);
        if (stored is null)
            return AppResult<AppearanceModel>.Fail(BrandErrors.NotFound("Appearance"));
        if (stored.Status == AppearanceStatus.Cancelled)
            return AppResult<AppearanceModel>.Fail(BrandErrors.AppearanceCancelled());
        if (stored.Revision != request.ExpectedRevision)
            return AppResult<AppearanceModel>.Fail(BrandErrors.AppearanceStale(stored.Revision));

        var cancelled = stored with
        {
            Revision = stored.Revision + 1,
            Status = AppearanceStatus.Cancelled,
            UpdatedAt = time.GetUtcNow(),
            UpdatedBySubject = request.Actor?.Subject,
            UpdatedByName = request.Actor?.Name,
            Json = (stored.ToAppearance() with { Status = AppearanceStatus.Cancelled }).ToJson(),
        };
        var saved = await appearances.UpdateAsync(cancelled, stored.Revision, ct);
        if (saved is Result<AppearanceEntity>.Failure conflict)
            return AppResult<AppearanceModel>.Fail(conflict.Error);

        kit.Clear();
        return AppResult<AppearanceModel>.Ok(cancelled.ToModel());
    }
}
