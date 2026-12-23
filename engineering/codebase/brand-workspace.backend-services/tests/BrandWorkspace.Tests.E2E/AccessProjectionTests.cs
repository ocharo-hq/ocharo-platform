using System.Net;
using AwesomeAssertions;
using BrandWorkspace.Application.Access.Repositories;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>Desk's projection of signed-in people follows their email; no claim of theirs fails a request.</summary>
public sealed class AccessProjectionTests(PreparationDatabaseFixture fixture)
    : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task Projection_ShouldFollowAChangedEmail_AndKeepItWhenATokenCarriesNone()
    {
        var organization = Guid.NewGuid();
        var subject = Guid.NewGuid().ToString("D");
        var first = $"first-{subject}@example.test";
        var second = $"second-{subject}@example.test";
        var people = fixture.Factory.Services.GetRequiredService<IAccessRepository>();

        await SignInAsync(organization, subject, "Fixture person", first);
        await SignInAsync(organization, subject, "Fixture person", second);

        (await ProjectedAsync(subject)).Email.Should().Be(second);
        (await people.FindPersonAsync(second, CancellationToken.None)).Should().Be(subject);
        (await people.FindPersonAsync(first, CancellationToken.None)).Should().BeNull();

        await SignInAsync(organization, subject, "Renamed person", "");

        (await ProjectedAsync(subject)).Should().Be(("Renamed person", second));
    }

    [Fact]
    public async Task Projection_ShouldCutAWideNameBetweenCharacters()
    {
        var subject = Guid.NewGuid().ToString("D");
        var letters = new string('a', 119);

        await SignInAsync(Guid.NewGuid(), subject, letters + "\U0001F600", $"{subject}@example.test");

        (await ProjectedAsync(subject)).Name.Should().Be(letters);
    }

    [Fact]
    public async Task Projection_ShouldStoreNoEmail_WhenItIsWiderThanItsColumn()
    {
        var subject = Guid.NewGuid().ToString("D");

        await SignInAsync(Guid.NewGuid(), subject, "Fixture person", new string('a', 300) + "@example.test");

        (await ProjectedAsync(subject)).Should().Be(("Fixture person", null));
    }

    /// <summary>Signs the person in by one organization request, which projects their claims.</summary>
    private async Task SignInAsync(Guid organization, string subject, string name, string email)
    {
        DeskTestHost.Register(new(subject, organization, "owner", name, email));
        using var client = DeskTestHost.CreateClient(fixture.Factory, subject);
        using var response = await client.GetAsync($"/api/organizations/{organization}/brands");
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private async Task<(string Name, string? Email)> ProjectedAsync(string subject)
    {
        await using var dataSource = NpgsqlDataSource.Create(fixture.ConnectionString);
        await using var command = dataSource.CreateCommand(
            "SELECT \"DisplayName\", \"Email\" FROM access.users WHERE id = $1");
        command.Parameters.AddWithValue(subject);
        await using var reader = await command.ExecuteReaderAsync();
        (await reader.ReadAsync()).Should().BeTrue();
        return (reader.GetString(0), await reader.IsDBNullAsync(1) ? null : reader.GetString(1));
    }
}
