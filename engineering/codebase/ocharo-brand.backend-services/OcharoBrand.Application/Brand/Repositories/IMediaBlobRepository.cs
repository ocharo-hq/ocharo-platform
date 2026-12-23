using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Application.Brand.Repositories;

/// <summary>Defines access to the stored images' rows.</summary>
public interface IMediaBlobRepository
{
    /// <summary>Gets a stored image by its SHA-256.</summary>
    Task<MediaBlobEntity?> GetByShaAsync(string sha256, CancellationToken ct);

    /// <summary>Gets the stored images with the given SHA-256 values.</summary>
    Task<IReadOnlyList<MediaBlobEntity>> GetByShasAsync(IReadOnlyCollection<string> shas, CancellationToken ct);

    /// <summary>Gets the images stored before WoD Files, which still have no file id.</summary>
    Task<IReadOnlyList<MediaBlobEntity>> GetWithoutFileAsync(CancellationToken ct);

    /// <summary>Adds a stored image; one another request recorded first stays as it is.</summary>
    Task AddIfAbsentAsync(MediaBlobEntity image, CancellationToken ct);

    /// <summary>Updates the WoD Files file that holds an image's bytes.</summary>
    Task UpdateFileAsync(string sha256, string fileId, CancellationToken ct);

    /// <summary>Discloses the images that are still private.</summary>
    Task DiscloseRangeAsync(IReadOnlyCollection<string> shas, DateTimeOffset at, CancellationToken ct);
}
