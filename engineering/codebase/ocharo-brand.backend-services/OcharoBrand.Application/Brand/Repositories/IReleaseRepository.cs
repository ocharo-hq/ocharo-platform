using OcharoBrand.Domain.Brand.Entities;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Application.Brand.Repositories;

/// <summary>Defines access to the published releases.</summary>
public interface IReleaseRepository
{
    /// <summary>Gets the latest release, or none before the first publish.</summary>
    Task<ReleaseEntity?> GetLatestAsync(CancellationToken ct);

    /// <summary>Gets the latest release's version, or none before the first publish.</summary>
    Task<int?> GetLatestVersionAsync(CancellationToken ct);

    /// <summary>Gets a release by version.</summary>
    Task<ReleaseEntity?> GetByVersionAsync(int version, CancellationToken ct);

    /// <summary>Gets releases, newest first.</summary>
    /// <param name="before">The version the page ends before; none starts at the newest.</param>
    /// <param name="size">The most rows the page carries.</param>
    /// <param name="ct">Token to cancel the read.</param>
    Task<IReadOnlyList<ReleaseEntity>> GetPageAsync(int? before, int size, CancellationToken ct);

    /// <summary>Creates a release and discloses its images, or a conflict when its version was just taken.</summary>
    Task<Result<ReleaseEntity>> CreateAsync(ReleaseEntity release, IReadOnlyCollection<string> imageShas, CancellationToken ct);
}
