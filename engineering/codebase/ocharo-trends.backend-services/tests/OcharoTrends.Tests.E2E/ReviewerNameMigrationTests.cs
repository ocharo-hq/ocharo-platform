using AwesomeAssertions;
using Npgsql;
using OcharoTrends.Persistence.Trends.Repositories;
using Testcontainers.PostgreSql;
using Xunit;

namespace OcharoTrends.Tests.E2E;

/// <summary>Migration 002 applies and rolls back over stored reviews, each safe to run twice.</summary>
public sealed class ReviewerNameMigrationTests
{
    [Fact]
    public async Task ReviewerName_ShouldBeAddedAndDropped_WhenEachScriptRunsTwice()
    {
        await using var database = new PostgreSqlBuilder().WithImage("postgres:18-alpine").Build();
        await database.StartAsync();
        await using var source = NpgsqlDataSource.Create(database.GetConnectionString());
        await ExecuteAsync(source, "CREATE SCHEMA trends");
        await ExecuteAsync(source, Script("001-baseline/Apply.sql"));
        await ExecuteAsync(source, """
            INSERT INTO trends.video_reviews (organization_id, video_id, status, note, reviewer_subject)
            VALUES (gen_random_uuid(), 'video-1', 'useful', 'kept', 'subject')
            """);

        await ExecuteAsync(source, Script("002-reviewer-name/Apply.sql"));
        await ExecuteAsync(source, Script("002-reviewer-name/Apply.sql"));
        (await HasReviewerNameAsync(source)).Should().BeTrue();

        await ExecuteAsync(source, Script("002-reviewer-name/Rollback.sql"));
        await ExecuteAsync(source, Script("002-reviewer-name/Rollback.sql"));
        (await HasReviewerNameAsync(source)).Should().BeFalse();

        await ExecuteAsync(source, Script("002-reviewer-name/Apply.sql"));
        await using var command = source.CreateCommand("SELECT count(*) FROM trends.video_reviews WHERE note = 'kept'");
        (await command.ExecuteScalarAsync()).Should().Be(1L);
    }

    private static string Script(string name)
    {
        using var stream = typeof(ReviewStore).Assembly.GetManifestResourceStream($"OcharoTrends/Migrations/{name}")
            ?? throw new InvalidOperationException($"No embedded migration {name}.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd().Replace("{{schema}}", "trends", StringComparison.Ordinal);
    }

    private static async Task ExecuteAsync(NpgsqlDataSource source, string sql)
    {
        await using var command = source.CreateCommand(sql);
        await command.ExecuteNonQueryAsync();
    }

    private static async Task<bool> HasReviewerNameAsync(NpgsqlDataSource source)
    {
        await using var command = source.CreateCommand("""
            SELECT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'trends' AND table_name = 'video_reviews' AND column_name = 'reviewer_name')
            """);
        return (bool)(await command.ExecuteScalarAsync())!;
    }
}
