using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Application.Brand.Repositories;

/// <summary>Defines access to the uploaded logo versions.</summary>
public interface ILogoVersionRepository
{
    /// <summary>Gets every logo version.</summary>
    Task<IReadOnlyList<LogoVersionEntity>> GetAllAsync(CancellationToken ct);

    /// <summary>Gets the logo versions with the given ids.</summary>
    Task<IReadOnlyList<LogoVersionEntity>> GetByIdsAsync(IReadOnlyCollection<string> ids, CancellationToken ct);

    /// <summary>Gets a logo version by id.</summary>
    Task<LogoVersionEntity?> GetByIdAsync(string id, CancellationToken ct);

    /// <summary>Gets the version a slot already has for a file.</summary>
    Task<LogoVersionEntity?> GetByFileAsync(string slot, string sha256, CancellationToken ct);

    /// <summary>Creates a logo version.</summary>
    Task CreateAsync(LogoVersionEntity version, CancellationToken ct);

    /// <summary>Updates a logo version's document and approval.</summary>
    Task UpdateAsync(LogoVersionEntity version, CancellationToken ct);
}
