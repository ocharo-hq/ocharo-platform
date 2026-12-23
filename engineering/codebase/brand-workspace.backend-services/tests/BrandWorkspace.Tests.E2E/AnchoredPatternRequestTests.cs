using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using BrandWorkspace.Domain.Commerce.Models;
using Npgsql;
using OcharoBrand.Domain.Brand;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>A slug ending in a line break is answered before PostgreSQL refuses it.</summary>
public sealed class AnchoredPatternRequestTests(PreparationDatabaseFixture fixture)
    : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task DraftSave_ShouldRefuseABrandSlugEndingInALineBreak()
    {
        var owner = await fixture.CreateOwnerAsync();
        using var client = await fixture.LoginAsync(owner);
        using var created = await client.PostAsJsonAsync(
            $"/api/organizations/{owner.OrganizationId}/brands",
            new { name = "Slug fixture", timeZone = "UTC" });
        var brand = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("data").GetProperty("id")
            .GetGuid();

        using var saved = await client.PutAsJsonAsync(
            $"/api/organizations/{owner.OrganizationId}/brands/{brand}/commerce",
            new
            {
                expectedRevision = 0,
                snapshot = new CommerceSnapshot
                {
                    Slug = "slug-fixture\n",
                    Identity = new BrandIdentity { Name = "Slug fixture" },
                },
            });

        saved.StatusCode.Should().Be(HttpStatusCode.BadRequest, await saved.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task SignIn_ShouldDeriveAnOrganizationSlug_WhenTheClaimedOneEndsInALineBreak()
    {
        var organization = Guid.NewGuid();
        var subject = Guid.NewGuid().ToString("D");
        DeskTestHost.Register(new(subject, organization, "owner", "Fixture person", $"{subject}@example.test",
            OrganizationSlug: "slug-claim\n"));
        using var client = DeskTestHost.CreateClient(fixture.Factory, subject);

        using var response = await client.GetAsync($"/api/organizations/{organization}/brands");

        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        await using var dataSource = NpgsqlDataSource.Create(fixture.ConnectionString);
        await using var command = dataSource.CreateCommand(
            $"SELECT slug FROM access.organizations WHERE id='{organization}'");
        ((string)(await command.ExecuteScalarAsync())!).Should().StartWith("org-");
    }
}
