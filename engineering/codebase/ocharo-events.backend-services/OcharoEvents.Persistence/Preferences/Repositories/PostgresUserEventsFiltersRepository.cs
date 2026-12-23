using System.Text.Json;
using Npgsql;
using NpgsqlTypes;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Domain.Preferences.Models;
using OcharoEvents.Application.Preferences.Repositories;
using WoD.Sdk.Beta.Be.Foundation.Serialization;

namespace OcharoEvents.Persistence.Preferences.Repositories;

/// <summary>Accesses the Events filters people saved, one row per person and organization.</summary>
/// <remarks>The <c>filters</c> column is stored JSON; a document that no longer reads as filters throws.</remarks>
public sealed class PostgresUserEventsFiltersRepository(NpgsqlDataSource dataSource) : IUserEventsFiltersRepository
{
    private const string Table = $"{EventsDatabaseConstants.Schema}.user_events_filters";
    private const string Insert =
        $"INSERT INTO {Table} AS stored (user_id, organization_id, filters, updated_at_utc) VALUES ($1, $2, $3, $4)";
    private const string ByOwner = "ON CONFLICT (user_id, organization_id)";

    /// <inheritdoc />
    public async Task<SavedEventsFiltersModel?> GetAsync(string userId, Guid organizationId, CancellationToken token)
    {
        await using var command = dataSource.CreateCommand(
            $"SELECT filters, updated_at_utc, revision FROM {Table} WHERE user_id = $1 AND organization_id = $2");
        command.Parameters.AddWithValue(userId);
        command.Parameters.AddWithValue(organizationId);
        await using var reader = await command.ExecuteReaderAsync(token);
        if (!await reader.ReadAsync(token))
            return null;
        var filters = JsonSerializer.Deserialize<EventsFilters>(reader.GetString(0), StoredJsonConstants.Default)
            ?? throw new InvalidOperationException($"A saved events filters document in {Table} is not an object.");
        return new SavedEventsFiltersModel
        {
            Filters = filters,
            UpdatedAtUtc = reader.GetFieldValue<DateTimeOffset>(1),
            Revision = reader.GetInt64(2),
        };
    }

    /// <inheritdoc />
    public async Task<long?> SaveAsync(
        string userId,
        Guid organizationId,
        SavedEventsFiltersModel saved,
        long? expectedRevision,
        CancellationToken token)
    {
        ArgumentNullException.ThrowIfNull(saved);
        // One statement each, so no save lands between the revision's check and the write.
        await using var command = dataSource.CreateCommand(expectedRevision switch
        {
            null => $"""
                {Insert}
                {ByOwner} DO UPDATE SET filters = EXCLUDED.filters, updated_at_utc = EXCLUDED.updated_at_utc,
                    revision = stored.revision + 1
                RETURNING revision
                """,
            0 => $"{Insert} {ByOwner} DO NOTHING RETURNING revision",
            _ => $"""
                UPDATE {Table} SET filters = $3, updated_at_utc = $4, revision = revision + 1
                WHERE user_id = $1 AND organization_id = $2 AND revision = $5
                RETURNING revision
                """,
        });
        command.Parameters.AddWithValue(userId);
        command.Parameters.AddWithValue(organizationId);
        command.Parameters.Add(new NpgsqlParameter
        {
            NpgsqlDbType = NpgsqlDbType.Jsonb,
            Value = JsonSerializer.Serialize(saved.Filters, StoredJsonConstants.Default),
        });
        command.Parameters.AddWithValue(saved.UpdatedAtUtc);
        if (expectedRevision is > 0)
            command.Parameters.AddWithValue(expectedRevision.Value);
        return await command.ExecuteScalarAsync(token) as long?;
    }

    /// <inheritdoc />
    public async Task DeleteAsync(string userId, Guid organizationId, CancellationToken token)
    {
        await using var command = dataSource.CreateCommand(
            $"DELETE FROM {Table} WHERE user_id = $1 AND organization_id = $2");
        command.Parameters.AddWithValue(userId);
        command.Parameters.AddWithValue(organizationId);
        await command.ExecuteNonQueryAsync(token);
    }
}
