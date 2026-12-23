using OcharoEvents.Application.Preferences.Models;

namespace OcharoEvents.Application.Preferences.Repositories;

/// <summary>Accesses the Events filters a person saved for an organization, one row for each pair.</summary>
public interface IUserEventsFiltersRepository
{
    /// <summary>Gets what the person saved for the organization, or null when nothing is saved.</summary>
    /// <param name="userId">The person's subject.</param>
    /// <param name="organizationId">The organization the filters belong to.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The saved filters; null when nothing is saved.</returns>
    Task<SavedEventsFiltersModel?> GetAsync(string userId, Guid organizationId, CancellationToken token);

    /// <summary>Replaces or first saves the person's set in one step, raising the row's revision.</summary>
    /// <param name="userId">The person's subject.</param>
    /// <param name="organizationId">The organization the filters belong to.</param>
    /// <param name="saved">The filters and the instant they were saved.</param>
    /// <param name="expectedRevision">The revision the row must stand at, 0 for no row; null saves regardless.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The row's new revision; null when it stands at another one, with nothing saved.</returns>
    Task<long?> SaveAsync(
        string userId,
        Guid organizationId,
        SavedEventsFiltersModel saved,
        long? expectedRevision,
        CancellationToken token);

    /// <summary>Deletes what the person saved for the organization; nothing saved is not a failure.</summary>
    /// <param name="userId">The person's subject.</param>
    /// <param name="organizationId">The organization the filters belong to.</param>
    /// <param name="token">The token that cancels the call.</param>
    Task DeleteAsync(string userId, Guid organizationId, CancellationToken token);
}
