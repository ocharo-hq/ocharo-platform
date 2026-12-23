using OcharoBrand.Domain.Brand.Entities;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Application.Brand.Repositories;

/// <summary>Defines access to the scheduled and cancelled appearances.</summary>
public interface IAppearanceRepository
{
    /// <summary>Gets every appearance, latest start first.</summary>
    Task<IReadOnlyList<AppearanceEntity>> GetAllAsync(CancellationToken ct);

    /// <summary>Gets the scheduled appearances that have not ended.</summary>
    Task<IReadOnlyList<AppearanceEntity>> GetUpcomingAsync(DateTimeOffset now, CancellationToken ct);

    /// <summary>Gets an appearance by id.</summary>
    Task<AppearanceEntity?> GetByIdAsync(string id, CancellationToken ct);

    /// <summary>Gets another scheduled appearance whose window meets the given one.</summary>
    Task<AppearanceEntity?> GetOverlappingAsync(string id, DateTimeOffset startsAt, DateTimeOffset endsAt, CancellationToken ct);

    /// <summary>Creates an appearance, or a conflict when its window meets a scheduled one.</summary>
    Task<Result<AppearanceEntity>> CreateAsync(AppearanceEntity appearance, CancellationToken ct);

    /// <summary>Updates an appearance; a conflict when its revision is stale or its window is taken.</summary>
    Task<Result<AppearanceEntity>> UpdateAsync(AppearanceEntity appearance, int expectedRevision, CancellationToken ct);
}
