using System.Text.Json;
using Npgsql;
using NpgsqlTypes;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Domain.Preferences.Models;
using OcharoEvents.Application.Preferences.Repositories;
using WoW.Two.Sdk.Beta.Be.Foundation.Serialization;

namespace OcharoEvents.Persistence.Preferences.Repositories;

/// <summary>Accesses the Events filters people saved, in <c>ocharo_events.user_events_filters</c>: one row for each person and
/// organization, its <c>filters</c> column a JSON document of the five lists.</summary>
/// <remarks>It reaches its table as the key ring does, through the shared <see cref="NpgsqlDataSource"/>. The document is
/// written and read with the stored-JSON preset, <see cref="StoredJsonConstants.Default"/>. Only this service writes it, so a
/// stored document that no longer reads as filters is a defect and throws; it is never taken for "nothing saved".</remarks>
public sealed class UserEventsFiltersRepository(NpgsqlDataSource dataSource) : IUserEventsFiltersRepository
{
    private const string Table = $"{EventsDatabaseConstants.Schema}.user_events_filters";

    /// <inheritdoc />
    public async Task<SavedEventsFiltersModel?> GetAsync(string userId, Guid organizationId, CancellationToken token)
    {
        await using var command = dataSource.CreateCommand(
            $"SELECT filters, updated_at_utc FROM {Table} WHERE user_id = $1 AND organization_id = $2");
        command.Parameters.AddWithValue(userId);
        command.Parameters.AddWithValue(organizationId);
        await using var reader = await command.ExecuteReaderAsync(token);
        if (!await reader.ReadAsync(token))
            return null;
        var filters = JsonSerializer.Deserialize<EventsFilters>(reader.GetString(0), StoredJsonConstants.Default)
            ?? throw new InvalidOperationException($"A saved events filters document in {Table} is not an object.");
        return new SavedEventsFiltersModel { Filters = filters, UpdatedAtUtc = reader.GetFieldValue<DateTimeOffset>(1) };
    }

    /// <inheritdoc />
    public async Task SaveAsync(string userId, Guid organizationId, SavedEventsFiltersModel saved, CancellationToken token)
    {
        ArgumentNullException.ThrowIfNull(saved);
        await using var command = dataSource.CreateCommand(
            $"""
            INSERT INTO {Table} (user_id, organization_id, filters, updated_at_utc) VALUES ($1, $2, $3, $4)
            ON CONFLICT (user_id, organization_id) DO UPDATE SET filters = EXCLUDED.filters, updated_at_utc = EXCLUDED.updated_at_utc
            """);
        command.Parameters.AddWithValue(userId);
        command.Parameters.AddWithValue(organizationId);
        command.Parameters.Add(new NpgsqlParameter
        {
            NpgsqlDbType = NpgsqlDbType.Jsonb,
            Value = JsonSerializer.Serialize(saved.Filters, StoredJsonConstants.Default),
        });
        command.Parameters.AddWithValue(saved.UpdatedAtUtc);
        await command.ExecuteNonQueryAsync(token);
    }

    /// <inheritdoc />
    public async Task DeleteAsync(string userId, Guid organizationId, CancellationToken token)
    {
        await using var command = dataSource.CreateCommand($"DELETE FROM {Table} WHERE user_id = $1 AND organization_id = $2");
        command.Parameters.AddWithValue(userId);
        command.Parameters.AddWithValue(organizationId);
        await command.ExecuteNonQueryAsync(token);
    }
}
