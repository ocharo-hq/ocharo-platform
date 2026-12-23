using System.Data.Common;
using AwesomeAssertions;
using BrandWorkspace.Application.Preparation.Models;
using BrandWorkspace.Domain.Preparation.Enums;
using BrandWorkspace.Infrastructure.Files.Services;
using BrandWorkspace.Infrastructure.Preparation.Services;
using BrandWorkspace.Persistence.Preparation.Repositories;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using WoD.Sdk.Beta.Be.Data.Abstractions;
using WoD.Sdk.Beta.Be.Foundation.Results;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>An export's link is answered without reading its ZIP out of PostgreSQL.</summary>
public sealed class ExportFileLookupTests(PreparationDatabaseFixture fixture)
    : IClassFixture<PreparationDatabaseFixture>
{
    private static readonly CancellationToken Token = CancellationToken.None;

    [Fact]
    public async Task FileLookup_ShouldNameTheFile_WithoutReadingTheZip()
    {
        var owner = await fixture.CreateOwnerAsync();
        var brand = await fixture.Service.CreateBrandAsync(owner, "Export fixture", "UTC", Token);
        var input = new DraftInput(brand.Id, "Export", "Caption", "en", "manual", "", []);
        var draft = await fixture.Service.SaveDraftAsync(owner, null, null, input, Token);
        await fixture.Service.ReviewAsync(owner, draft.Id, 1, ReviewAction.Request, null, Token);
        await fixture.Service.ReviewAsync(owner, draft.Id, 1, ReviewAction.Approve, null, Token);
        var export = await fixture.Service.CreateExportAsync(owner, draft.Id, 1, Guid.NewGuid(), Token);
        // The backfill found the ZIP in Files; a login that cannot select its bytes stands in for the size of them.
        await ExecuteAsync($"""
            INSERT INTO preparation.export_files VALUES ('{owner.OrganizationId}','{export.Id}','held');
            CREATE ROLE no_bytes LOGIN PASSWORD 'no-bytes';
            GRANT USAGE ON SCHEMA preparation TO no_bytes;
            GRANT SELECT ON preparation.export_files TO no_bytes;
            GRANT SELECT (organization_id, id, file_id, sha256) ON preparation.exports TO no_bytes;
            """);
        var login = new NpgsqlConnectionStringBuilder(fixture.ConnectionString)
        {
            Username = "no_bytes",
            Password = "no-bytes",
        };
        await using var limited = NpgsqlDataSource.Create(login.ConnectionString);
        await using var services = new ServiceCollection()
            .AddSingleton<DbDataSource>(limited)
            .AddDataSourceConnectionFactory()
            .BuildServiceProvider();
        var repository = new PreparationRepository(
            services.GetRequiredService<IDbConnectionFactory>(),
            TimeProvider.System,
            new ManualPackageBuilder(),
            NoDeskFiles.Instance);

        var lookup = (await repository.GetExportFileAsync(owner.OrganizationId, export.Id, Token)).ValueOrThrow();

        lookup.FileId.Should().Be("held");
    }

    private async Task ExecuteAsync(string sql)
    {
        await using var command = fixture.DataSource.CreateCommand(sql);
        await command.ExecuteNonQueryAsync();
    }
}
