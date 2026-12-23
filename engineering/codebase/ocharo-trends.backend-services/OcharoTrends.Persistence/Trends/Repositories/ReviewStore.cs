using Npgsql;
using NpgsqlTypes;
using OcharoTrends.Domain.Trends.Models;
using OcharoTrends.Application.Trends.Repositories;

namespace OcharoTrends.Persistence.Trends.Repositories;

public sealed class ReviewStore(NpgsqlDataSource dataSource) : IReviewRepository
{
    private const string SelectReviews = """
        SELECT video_id, status, note, reviewer_subject, reviewer_name, updated_at
        FROM trends.video_reviews
        WHERE organization_id = $1
        """;

    // A version is whole milliseconds, so a client that rounds the instant still echoes it, and every write raises it.
    private const string InsertReview = """
        INSERT INTO trends.video_reviews (organization_id, video_id, status, note, reviewer_subject, reviewer_name, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, date_trunc('milliseconds', now()))
        ON CONFLICT (organization_id, video_id) DO NOTHING
        RETURNING updated_at
        """;

    private const string UpdateReview = """
        UPDATE trends.video_reviews
        SET status = $3, note = $4, reviewer_subject = $5, reviewer_name = $6,
            updated_at = greatest(date_trunc('milliseconds', now()), updated_at + interval '1 millisecond')
        WHERE organization_id = $1 AND video_id = $2 AND updated_at = $7
        RETURNING updated_at
        """;

    public async Task<IReadOnlyDictionary<string, StoredReview>> ListAsync(Guid organization, CancellationToken cancellationToken)
    {
        await using var command = dataSource.CreateCommand(SelectReviews);
        command.Parameters.AddWithValue(organization);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var reviews = new Dictionary<string, StoredReview>(StringComparer.Ordinal);
        while (await reader.ReadAsync(cancellationToken))
            reviews.Add(reader.GetString(0), Read(reader));
        return reviews;
    }

    public async Task<StoredReview?> FindAsync(Guid organization, string videoId, CancellationToken cancellationToken)
    {
        await using var command = dataSource.CreateCommand(SelectReviews + " AND video_id = $2");
        command.Parameters.AddWithValue(organization);
        command.Parameters.AddWithValue(videoId);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken) ? Read(reader) : null;
    }

    public async Task<StoredReview?> SaveAsync(Guid organization, string videoId, Review review, Reviewer reviewer,
        DateTimeOffset? expectedUpdatedAt, CancellationToken cancellationToken)
    {
        await using var command = dataSource.CreateCommand(expectedUpdatedAt is null ? InsertReview : UpdateReview);
        command.Parameters.AddWithValue(organization);
        command.Parameters.AddWithValue(videoId);
        command.Parameters.AddWithValue(review.Status);
        command.Parameters.AddWithValue(review.Note);
        command.Parameters.AddWithValue(reviewer.Subject);
        command.Parameters.Add(new NpgsqlParameter
        {
            Value = (object?)reviewer.Name ?? DBNull.Value,
            NpgsqlDbType = NpgsqlDbType.Text,
        });
        if (expectedUpdatedAt is { } expected)
            command.Parameters.AddWithValue(expected.ToUniversalTime());

        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken)
            ? new StoredReview(review, reviewer, reader.GetFieldValue<DateTimeOffset>(0))
            : null;
    }

    private static StoredReview Read(NpgsqlDataReader reader) => new(
        new Review(reader.GetString(1), reader.GetString(2)),
        new Reviewer(reader.GetString(3), reader.IsDBNull(4) ? null : reader.GetString(4)),
        reader.GetFieldValue<DateTimeOffset>(5));
}
