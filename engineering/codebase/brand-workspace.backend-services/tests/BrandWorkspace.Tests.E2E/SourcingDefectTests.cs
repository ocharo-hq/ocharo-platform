using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using AwesomeAssertions;
using BrandWorkspace.Application.Access.Models;
using BrandWorkspace.Application.Sourcing.Models;
using BrandWorkspace.Application.Sourcing.Repositories;
using BrandWorkspace.Domain.Sourcing.Constants;
using BrandWorkspace.Domain.Sourcing.Enums;
using BrandWorkspace.Infrastructure.Sourcing.Services;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using SkiaSharp;
using WoD.Sdk.Beta.Be.Foundation.Naming;
using WoD.Sdk.Beta.Be.Foundation.Results;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>Sourcing under a concurrent delete, a duplicate upload, a failing import and long lists.</summary>
public sealed class SourcingDefectTests(PreparationDatabaseFixture fixture)
    : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task Route_ShouldAnswer400_WhenItsPersonIsDeletedUnderIt()
    {
        var owner = await fixture.CreateOwnerAsync();
        using var client = await fixture.LoginAsync(owner);
        var path = Path(owner);
        var supplier = await IdAsync(await client.PostAsJsonAsync($"{path}/suppliers", new { name = "Racing" }));
        var person = await IdAsync(await client.PostAsJsonAsync(
            $"{path}/suppliers/{supplier}/people",
            new { name = "Person Example" }));

        await using var connection = await fixture.DataSource.OpenConnectionAsync();
        await using var deletion = await connection.BeginTransactionAsync();
        await using (var delete = new NpgsqlCommand(
            "DELETE FROM sourcing.people WHERE organization_id=$1 AND id=$2", connection, deletion))
        {
            delete.Parameters.AddWithValue(owner.OrganizationId);
            delete.Parameters.AddWithValue(person);
            (await delete.ExecuteNonQueryAsync()).Should().Be(1);
        }
        var route = client.PostAsJsonAsync(
            $"{path}/suppliers/{supplier}/routes",
            new { channel = "email", destination = "person@example.test", personId = person });
        await WaitForALockAsync();
        await deletion.CommitAsync();

        using var answer = await route;
        answer.StatusCode.Should().Be(HttpStatusCode.BadRequest, await answer.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Upload_ShouldAnswerADuplicateFromItsHash_WithoutDecodingIt()
    {
        var owner = await fixture.CreateOwnerAsync();
        using var client = await fixture.LoginAsync(owner);
        var bytes = Encoding.UTF8.GetBytes("bytes no inspector accepts");
        // A row for these bytes that only the hash lookup can reach: decoding them would refuse the upload.
        await using (var command = fixture.DataSource.CreateCommand("""
            INSERT INTO sourcing.media_contents(organization_id, sha256, bytes) VALUES ($1, $2, $3);
            """))
        {
            command.Parameters.AddWithValue(owner.OrganizationId);
            command.Parameters.AddWithValue(Sha(bytes));
            command.Parameters.AddWithValue(bytes);
            await command.ExecuteNonQueryAsync();
        }
        await using (var command = fixture.DataSource.CreateCommand("""
            INSERT INTO sourcing.media(organization_id, id, sha256, content_type, byte_size, has_thumbnail, capture,
                original_name, caption, has_location, revision, created_by, created_at, updated_at)
            VALUES ($1, gen_random_uuid(), $2, 'application/pdf', $3, false, 'original', 'kept.pdf', '', false, 1, $4,
                now(), now())
            """))
        {
            command.Parameters.AddWithValue(owner.OrganizationId);
            command.Parameters.AddWithValue(Sha(bytes));
            command.Parameters.AddWithValue(bytes.Length);
            command.Parameters.AddWithValue(owner.UserId);
            await command.ExecuteNonQueryAsync();
        }

        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(bytes), "file", "again.pdf");
        var upload = await DataAsync(await client.PostAsync($"{Path(owner)}/media", form));

        upload.GetProperty("duplicate").GetBoolean().Should().BeTrue();
    }

    [Fact]
    public async Task Lists_ShouldNameTheWholeListsSizeInAHeader()
    {
        var owner = await fixture.CreateOwnerAsync();
        using var client = await fixture.LoginAsync(owner);
        var path = Path(owner);
        foreach (var name in new[] { "Alpha", "Beta", "Gamma" })
            await DataAsync(await client.PostAsJsonAsync($"{path}/suppliers", new { name }));
        foreach (var color in new[] { SKColors.Red, SKColors.Blue })
        {
            using var form = new MultipartFormDataContent();
            form.Add(new ByteArrayContent(Png(color)), "file", "fixture.png");
            await DataAsync(await client.PostAsync($"{path}/media", form));
        }

        using var suppliers = await client.GetAsync($"{path}/suppliers?limit=2");
        using var past = await client.GetAsync($"{path}/suppliers?limit=2&offset=10");
        using var searched = await client.GetAsync($"{path}/suppliers?query=alp");
        using var media = await client.GetAsync($"{path}/media?limit=1&unassigned=true");

        Total(suppliers).Should().Be(3);
        (await DataAsync(suppliers)).GetArrayLength().Should().Be(2);
        Total(past).Should().Be(3, "a page past the end still says how long the list is");
        Total(searched).Should().Be(1);
        Total(media).Should().Be(2);
    }

    [Fact]
    public async Task Import_ShouldReportWhatItWrote_WhenAWriteStopsIt()
    {
        var owner = await fixture.CreateOwnerAsync();
        var directory = Directory.CreateTempSubdirectory("sourcing-abort-");
        try
        {
            var bundle = System.IO.Path.Combine(directory.FullName, "sourcing.json");
            await File.WriteAllTextAsync(bundle, JsonSerializer.Serialize(new
            {
                format = SourcingImportService.Format,
                source = "abort fixture",
                suppliers = new[]
                {
                    new
                    {
                        key = "first", name = "First Example",
                        routes = new[] { new { channel = "email", destination = "first@example.test" } },
                    },
                    new
                    {
                        key = "second", name = "Second Example",
                        routes = new[] { new { channel = "email", destination = "stop@example.test" } },
                    },
                    new
                    {
                        key = "third", name = "Third Example",
                        routes = new[] { new { channel = "email", destination = "third@example.test" } },
                    },
                },
            }));
            await ExecuteAsync("""
                CREATE OR REPLACE FUNCTION sourcing.stop_import() RETURNS trigger LANGUAGE plpgsql AS
                    $$ BEGIN RAISE EXCEPTION 'stopped by the test'; END $$;
                CREATE TRIGGER stop_import BEFORE INSERT ON sourcing.contact_routes
                    FOR EACH ROW WHEN (NEW.destination = 'stop@example.test') EXECUTE FUNCTION sourcing.stop_import();
                """);
            try
            {
                using var scope = fixture.Factory.Services.CreateScope();
                var report = (await scope.ServiceProvider.GetRequiredService<SourcingImportService>()
                    .ImportAsync(owner, bundle, dryRun: false, CancellationToken.None)).ValueOrThrow();

                report.Aborted.Should().BeTrue();
                report.Suppliers.Created.Should().Be(2, "both suppliers before the stop are in Desk");
                report.Routes.Created.Should().Be(1);
                report.Routes.Failed.Should().Be(1);
                report.Failures.Should().ContainSingle().Which.Item.Should().Be("supplier second route email");
            }
            finally
            {
                await ExecuteAsync("DROP TRIGGER stop_import ON sourcing.contact_routes");
            }
        }
        finally { directory.Delete(true); }
    }

    [Fact]
    public async Task Import_ShouldReportWhatItWrote_WhenItIsCancelled()
    {
        var owner = await fixture.CreateOwnerAsync();
        var directory = Directory.CreateTempSubdirectory("sourcing-cancel-");
        try
        {
            var bundle = System.IO.Path.Combine(directory.FullName, "sourcing.json");
            await File.WriteAllTextAsync(bundle, JsonSerializer.Serialize(new
            {
                format = SourcingImportService.Format,
                source = "cancel fixture",
                suppliers = new[]
                {
                    new { key = "first", name = "Kept Example" },
                    new { key = "second", name = "Held Example" },
                },
            }));
            // The second supplier waits on a key another session has not committed yet, and is cancelled there.
            await using var connection = await fixture.DataSource.OpenConnectionAsync();
            await using var holder = await connection.BeginTransactionAsync();
            await using (var command = new NpgsqlCommand("""
                INSERT INTO sourcing.suppliers(organization_id,id,import_key,name,stage,notes,revision,created_by,
                    created_at,updated_at)
                VALUES ($1,gen_random_uuid(),'second','Held Example','lead','',1,$2,now(),now())
                """, connection, holder))
            {
                command.Parameters.AddWithValue(owner.OrganizationId);
                command.Parameters.AddWithValue(owner.UserId);
                await command.ExecuteNonQueryAsync();
            }
            using var scope = fixture.Factory.Services.CreateScope();
            using var stop = new CancellationTokenSource();

            var import = scope.ServiceProvider.GetRequiredService<SourcingImportService>()
                .ImportAsync(owner, bundle, dryRun: false, stop.Token);
            await WaitForALockAsync();
            await stop.CancelAsync();
            var report = (await import).ValueOrThrow();

            report.Aborted.Should().BeTrue();
            report.Suppliers.Created.Should().Be(1);
            report.Suppliers.Failed.Should().Be(1);
            var failure = report.Failures.Should().ContainSingle().Which;
            failure.Item.Should().Be("supplier second");
            failure.Reason.Should().Contain("cancelled");
        }
        finally { directory.Delete(true); }
    }

    [Fact]
    public async Task Bounds_ShouldMatchTheDatabaseChecks()
    {
        var checks = await ChecksAsync();

        Labels(checks["sourcing.suppliers.stage"]).Should().BeEquivalentTo(Labels<SupplierStageType>());
        Labels(checks["sourcing.contact_routes.channel"]).Should().BeEquivalentTo(Labels<ContactChannelType>());
        Labels(checks["sourcing.media.capture"]).Should().BeEquivalentTo(Labels<MediaCaptureType>());
        foreach (var (column, bound) in new (string, long)[]
        {
            ("sourcing.suppliers.name", SourcingConstants.SupplierNameMaxLength),
            ("sourcing.suppliers.city", SourcingConstants.CityMaxLength),
            ("sourcing.suppliers.website", SourcingConstants.UrlMaxLength),
            ("sourcing.suppliers.notes", SourcingConstants.SupplierNotesMaxLength),
            ("sourcing.people.name", SourcingConstants.PersonNameMaxLength),
            ("sourcing.people.role", SourcingConstants.RoleMaxLength),
            ("sourcing.people.notes", SourcingConstants.NotesMaxLength),
            ("sourcing.contact_routes.destination", SourcingConstants.DestinationMaxLength),
            ("sourcing.contact_routes.label", SourcingConstants.RouteLabelMaxLength),
            ("sourcing.contact_routes.source_url", SourcingConstants.UrlMaxLength),
            ("sourcing.contact_routes.notes", SourcingConstants.NotesMaxLength),
            ("sourcing.media.caption", SourcingMediaConstants.CaptionMaxLength),
            ("sourcing.media.original_name", SourcingMediaConstants.OriginalNameMaxLength),
            ("sourcing.media.source_label", SourcingMediaConstants.SourceLabelMaxLength),
            ("sourcing.media.source_message_id", SourcingMediaConstants.SourceMessageMaxLength),
            ("sourcing.media.byte_size", SourcingMediaConstants.MaximumVideoBytes),
            ("sourcing.media.width", SourcingMediaConstants.MaximumDimension),
            ("sourcing.media.height", SourcingMediaConstants.MaximumDimension),
        })
            checks[column].Should().MatchRegex($@"\b{bound}\b", column);
    }

    [Fact]
    public async Task Repository_ShouldSkipTheBytes_WhenTheFilesCopyServesThem()
    {
        var owner = await fixture.CreateOwnerAsync();
        using var client = await fixture.LoginAsync(owner);
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(Png(SKColors.Green)), "file", "fixture.png");
        var mediaId = (await DataAsync(await client.PostAsync($"{Path(owner)}/media", form)))
            .GetProperty("media").GetProperty("id").GetGuid();
        await ExecuteAsync(
            $"UPDATE sourcing.media_contents SET file_id='held' WHERE organization_id='{owner.OrganizationId}'");
        using var scope = fixture.Factory.Services.CreateScope();
        var repository = scope.ServiceProvider.GetRequiredService<ISourcingRepository>();
        var token = CancellationToken.None;

        var linked = (await repository.GetMediaContentAsync(owner.OrganizationId, mediaId, true, token))
            .ValueOrThrow();
        var read = (await repository.GetMediaContentAsync(owner.OrganizationId, mediaId, false, token))
            .ValueOrThrow();
        var thumbnail = (await repository.GetMediaThumbnailAsync(owner.OrganizationId, mediaId, true, token))
            .ValueOrThrow();

        linked.Bytes.Should().BeNull();
        linked.FileId.Should().Be("held");
        read.Bytes.Should().NotBeNull();
        thumbnail.Bytes.Should().BeNull();
    }

    private async Task WaitForALockAsync()
    {
        for (var attempt = 0; attempt < 200; attempt++)
        {
            await using var command = fixture.DataSource.CreateCommand(
                "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type='Lock'");
            if ((long)(await command.ExecuteScalarAsync())! > 0) return;
            await Task.Delay(TimeSpan.FromMilliseconds(50));
        }
        throw new TimeoutException("The route write never reached the lock.");
    }

    private async Task<Dictionary<string, string>> ChecksAsync()
    {
        await using var command = fixture.DataSource.CreateCommand("""
            SELECT 'sourcing.' || t.relname || '.' || a.attname, pg_get_constraintdef(c.oid)
            FROM pg_constraint c
            JOIN pg_class t ON t.oid=c.conrelid
            JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=c.conkey[1]
            WHERE c.contype='c' AND t.relnamespace='sourcing'::regnamespace AND cardinality(c.conkey)=1
            """);
        await using var reader = await command.ExecuteReaderAsync();
        var checks = new Dictionary<string, string>(StringComparer.Ordinal);
        while (await reader.ReadAsync())
        {
            var column = reader.GetString(0);
            checks[column] = checks.GetValueOrDefault(column) + reader.GetString(1);
        }
        return checks;
    }

    private async Task ExecuteAsync(string sql)
    {
        await using var command = fixture.DataSource.CreateCommand(sql);
        await command.ExecuteNonQueryAsync();
    }

    private static IEnumerable<string> Labels(string check) =>
        Regex.Matches(check, "'([a-z_]+)'::text").Select(match => match.Groups[1].Value);

    private static IEnumerable<string> Labels<TEnum>()
        where TEnum : struct, Enum =>
        Enum.GetValues<TEnum>().Select(value => EnumNameMapper<TEnum>.ToLabel(value, CaseStyle.Snake));

    private static int Total(HttpResponseMessage response) =>
        int.Parse(response.Headers.GetValues("X-Total-Count").Single(), CultureInfo.InvariantCulture);

    private static string Path(OrganizationAccess access) => $"/api/organizations/{access.OrganizationId}/sourcing";

    private static string Sha(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));

    private static async Task<Guid> IdAsync(HttpResponseMessage response) =>
        (await DataAsync(response)).GetProperty("id").GetGuid();

    private static async Task<JsonElement> DataAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.Should().Be(HttpStatusCode.OK, body);
        return JsonDocument.Parse(body).RootElement.GetProperty("data").Clone();
    }

    private static byte[] Png(SKColor color)
    {
        using var bitmap = new SKBitmap(4, 4);
        bitmap.Erase(color);
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }
}
