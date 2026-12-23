using System.Net;
using System.Net.Http.Json;
using AwesomeAssertions;
using Npgsql;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>A withdrawal chosen as a deadlock's victim runs again, and gives up with a conflict.</summary>
public sealed class ReleaseWithdrawalTests(PreparationDatabaseFixture fixture)
    : IClassFixture<PreparationDatabaseFixture>
{
    [Theory]
    [InlineData(1, HttpStatusCode.NoContent)]
    [InlineData(3, HttpStatusCode.Conflict)]
    public async Task Withdraw_ShouldRunAgain_WhenItMeetsADeadlock(int deadlocks, HttpStatusCode expected)
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var release = await shop.ReleaseAsync(1);

        await using var connection = await fixture.DataSource.OpenConnectionAsync();
        await using var other = await connection.BeginTransactionAsync();
        // The other side takes the tables the other way round and never ends the deadlock itself.
        await ExecuteAsync(connection, "SET LOCAL deadlock_timeout='60s'");
        await ExecuteAsync(connection, "LOCK TABLE commerce.profiles IN SHARE ROW EXCLUSIVE MODE");
        var withdrawal = shop.Client.PostAsJsonAsync(
            $"{shop.Path}/releases/{release}/withdraw",
            new { reason = "Wrong copy" });
        for (var round = 0; round < deadlocks; round++)
        {
            await WaitForTheProfilesAsync();
            await ExecuteAsync(connection, "SAVEPOINT round");
            await ExecuteAsync(connection, "LOCK TABLE commerce.releases IN SHARE ROW EXCLUSIVE MODE");
            await ExecuteAsync(connection, "ROLLBACK TO SAVEPOINT round");
        }
        await other.RollbackAsync();

        using var answer = await withdrawal;
        answer.StatusCode.Should().Be(expected, await answer.Content.ReadAsStringAsync());
    }

    private async Task WaitForTheProfilesAsync()
    {
        for (var attempt = 0; attempt < 400; attempt++)
        {
            await using var command = fixture.DataSource.CreateCommand(
                "SELECT count(*) FROM pg_locks WHERE NOT granted AND relation='commerce.profiles'::regclass");
            if ((long)(await command.ExecuteScalarAsync())! > 0) return;
            await Task.Delay(TimeSpan.FromMilliseconds(25));
        }
        throw new TimeoutException("The withdrawal never reached the profiles.");
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }
}
