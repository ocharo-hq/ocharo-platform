using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Domain.Brand.Enums;
using OcharoBrand.Infrastructure.Brand.Caching;
using OcharoBrand.Infrastructure.Brand.Extensions;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.CommandHandlers;

/// <summary>Handles <see cref="AppearanceSaveCommand"/>: schedules, or changes from the opened revision.</summary>
public sealed class AppearanceSaveCommandHandler(
    IAppearanceRepository appearances, ILogoVersionRepository logoVersions, PublicKitCache kit, TimeProvider time)
    : ICommandHandler<AppearanceSaveCommand, AppResult<AppearanceModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<AppearanceModel>> HandleAsync(AppearanceSaveCommand request, CancellationToken ct)
    {
        AppearanceEntity? stored = null;
        if (request.Id.ToCleanText() is { } id)
        {
            stored = await appearances.GetByIdAsync(id, ct);
            if (stored is null)
                return Fail(BrandErrors.NotFound("Appearance"));
            if (stored.Status == AppearanceStatus.Cancelled)
                return Fail(BrandErrors.AppearanceCancelled());
            if (stored.Revision != request.ExpectedRevision)
                return Fail(BrandErrors.AppearanceStale(stored.Revision));
        }

        if ((await GetOverridesAsync(request.Overrides, ct)).IsFailure(out var invalid, out var overrides))
            return Fail(invalid);

        var appearance = new BrandAppearance
        {
            Id = stored?.Id ?? Guid.NewGuid().ToString("N")[..10],
            Name = request.Name!.Trim(),
            StartsAt = request.StartsAt.ToUniversalTime(),
            EndsAt = request.EndsAt.ToUniversalTime(),
            Overrides = overrides,
            AccentHex = request.AccentHex.ToCleanText()?.ToLowerInvariant(),
            Note = request.Note.ToCleanText(),
            LinkLabel = request.LinkLabel.ToCleanText(),
            LinkUrl = request.LinkUrl.ToCleanText(),
        };
        if (await appearances.GetOverlappingAsync(appearance.Id, appearance.StartsAt, appearance.EndsAt, ct) is { } overlapping)
            return Fail(BrandErrors.AppearanceOverlap(overlapping.ToAppearance().Name));

        var entity = ToEntity(appearance, stored, request.Actor);
        var saved = stored is null
            ? await appearances.CreateAsync(entity, ct)
            : await appearances.UpdateAsync(entity, stored.Revision, ct);
        if (saved is Result<AppearanceEntity>.Failure conflict)
            return Fail(conflict.Error);

        kit.Clear();
        return AppResult<AppearanceModel>.Ok(entity.ToModel());
    }

    /// <summary>The chosen file of each overridden slot, or why one cannot be used.</summary>
    private async Task<Result<Dictionary<string, string>>> GetOverridesAsync(IReadOnlyDictionary<string, string>? requested, CancellationToken ct)
    {
        var chosen = (requested ?? new Dictionary<string, string>()).Where(pair => !string.IsNullOrWhiteSpace(pair.Value))
            .ToDictionary(pair => pair.Key, pair => pair.Value);
        var versions = (await logoVersions.GetByIdsAsync(chosen.Values.Distinct().ToList(), ct)).ToDictionary(version => version.Id);
        foreach (var (slot, versionId) in chosen)
        {
            if (!versions.TryGetValue(versionId, out var version))
                return Result<Dictionary<string, string>>.Fail(BrandErrors.Invalid($"Unknown logo version for {slot}."));
            if (version.Slot != slot)
                return Result<Dictionary<string, string>>.Fail(BrandErrors.Invalid($"The {slot} override uses a file from another slot."));
        }

        return Result<Dictionary<string, string>>.Ok(chosen);
    }

    private AppearanceEntity ToEntity(BrandAppearance appearance, AppearanceEntity? stored, BrandActor? actor)
    {
        return new AppearanceEntity
        {
            Id = appearance.Id,
            Revision = stored is null ? AppearanceConstants.FirstRevision : stored.Revision + 1,
            StartsAt = appearance.StartsAt,
            EndsAt = appearance.EndsAt,
            Status = appearance.Status,
            ScheduledBySubject = stored is null ? actor?.Subject : stored.ScheduledBySubject,
            ScheduledByName = stored is null ? actor?.Name : stored.ScheduledByName,
            UpdatedAt = time.GetUtcNow(),
            UpdatedBySubject = actor?.Subject,
            UpdatedByName = actor?.Name,
            Json = appearance.ToJson(),
        };
    }

    private static AppResult<AppearanceModel> Fail(AppError error)
    {
        return AppResult<AppearanceModel>.Fail(error);
    }
}
