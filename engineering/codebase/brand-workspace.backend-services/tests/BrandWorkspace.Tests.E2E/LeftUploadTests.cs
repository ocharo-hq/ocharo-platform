using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using BrandWorkspace.Api;
using BrandWorkspace.Application.Access.Models;
using SkiaSharp;
using WoD.Sdk.Beta.Be.Files.References;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Testing;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>A file WoD Files took ends with its row, or without its reference, whoever leaves meanwhile.</summary>
public sealed class LeftUploadTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    [Theory]
    [InlineData("sourcing/media", "sourcing.media", "desk.sourcing-media")]
    [InlineData("media", "preparation.media", "desk.preparation-media")]
    public async Task CallerWhoLeaves_ShouldLeaveARowBehindTheFile(string route, string table, string recordType)
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        await using var host = Host(files);
        using var client = await fixture.LoginAsync(host, owner);
        using var caller = new CancellationTokenSource();
        files.Attaching = token => LeaveAsync(caller, token);

        var upload = () => SendAsync(client, owner, route, Png(SKColors.Teal), token: caller.Token);
        await upload.Should().ThrowAsync<OperationCanceledException>();

        await WaitForRowAsync(table, owner);
        var file = files.Of("desk").Should().ContainSingle().Subject;
        files.ReferencesOf(file.Id.ToString()).Should().ContainSingle(held => held.RecordType == recordType);
    }

    [Fact]
    public async Task CallerWhoLeavesAnExport_ShouldLeaveARowBehindTheZip()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        await using var host = Host(files);
        using var client = await fixture.LoginAsync(host, owner);
        var path = $"/api/organizations/{owner.OrganizationId}";
        var brand = (await PostAsync(client, $"{path}/brands", new { name = "Left", timeZone = "UTC" }))
            .GetProperty("id").GetGuid();
        var draft = (await PostAsync(client, $"{path}/drafts", new
        {
            brandId = brand,
            title = "Left",
            caption = "Caption",
            language = "en",
            destination = "manual",
            sourceNotes = "",
            mediaIds = Array.Empty<Guid>(),
        })).GetProperty("id").GetGuid();
        await PostAsync(client, $"{path}/drafts/{draft}/request-review", new { expectedRevision = 1 });
        await PostAsync(client, $"{path}/drafts/{draft}/approve", new { expectedRevision = 1 });
        using var caller = new CancellationTokenSource();
        files.Attaching = token => LeaveAsync(caller, token);

        var export = () => client.PostAsJsonAsync(
            $"{path}/drafts/{draft}/exports",
            new { expectedRevision = 1, idempotencyKey = Guid.NewGuid() },
            caller.Token);
        await export.Should().ThrowAsync<OperationCanceledException>();

        await WaitForRowAsync("preparation.exports", owner);
        files.ReferencesOf(files.Of("desk").Single().Id.ToString()).Should().ContainSingle();
    }

    [Fact]
    public async Task RowRefusedAfterFilesTookTheFile_ShouldGiveTheReferenceBack()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        await using var host = Host(files);
        using var client = await fixture.LoginAsync(host, owner);
        var supplier = await AddSupplierAsync(owner);
        files.Attaching = _ => RemoveSupplierAsync(supplier);

        using var refused = await SendAsync(client, owner, "sourcing/media", Png(SKColors.Plum), supplier);

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        files.ReferencesOf(files.Of("desk").Single().Id.ToString()).Should().BeEmpty("no record would ever release it");
    }

    [Fact]
    public async Task RowRefusedBesideAnotherUploadOfTheSameBytes_ShouldKeepTheReference()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        await using var host = Host(files);
        using var client = await fixture.LoginAsync(host, owner);
        var supplier = await AddSupplierAsync(owner);
        var bytes = Png(SKColors.Olive);
        files.Attaching = async _ =>
        {
            files.Attaching = null;
            using var other = await SendAsync(client, owner, "sourcing/media", bytes);
            other.StatusCode.Should().Be(HttpStatusCode.OK, await other.Content.ReadAsStringAsync());
            await RemoveSupplierAsync(supplier);
        };

        using var refused = await SendAsync(client, owner, "sourcing/media", bytes, supplier);

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        files.ReferencesOf(files.Of("desk").Single().Id.ToString()).Should().ContainSingle("the other row reads it");
    }

    [Fact]
    public async Task RowRefusedWhileFilesGoesDown_ShouldAnswerTheRefusalAndLogWhatStays()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        var events = new CapturedEvents();
        await using var host = Host(files, events);
        using var client = await fixture.LoginAsync(host, owner);
        var supplier = await AddSupplierAsync(owner);
        files.Attaching = _ => RemoveSupplierAsync(supplier);
        files.Releasing = () => files.Outage = AppErrorFactory.ExternalUnavailable("Files is down.");

        using var refused = await SendAsync(client, owner, "sourcing/media", Png(SKColors.Coral), supplier);

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        events.Of(8361).Should().ContainSingle();
    }

    /// <summary>Hangs up once Files holds the file, and lets the request notice it when it still listens.</summary>
    private static async Task LeaveAsync(CancellationTokenSource caller, CancellationToken request)
    {
        await caller.CancelAsync();
        await Task.WhenAny(Task.Delay(TimeSpan.FromSeconds(1), request));
    }

    private async Task WaitForRowAsync(string table, OrganizationAccess owner)
    {
        await using var command = fixture.DataSource.CreateCommand(
            $"SELECT count(*) FROM {table} WHERE organization_id=$1");
        command.Parameters.AddWithValue(owner.OrganizationId);
        for (var attempt = 0; attempt < 100 && (long)(await command.ExecuteScalarAsync())! == 0; attempt++)
            await Task.Delay(100);
        ((long)(await command.ExecuteScalarAsync())!).Should().Be(1, "the file has the row that will release it");
    }

    private async Task<Guid> AddSupplierAsync(OrganizationAccess owner)
    {
        var supplier = Guid.NewGuid();
        await using var command = fixture.DataSource.CreateCommand("""
            INSERT INTO sourcing.suppliers(organization_id,id,name,stage,notes,revision,created_by,created_at,
                updated_at)
            VALUES ($1,$2,'Fixture mill','lead','',1,$3,now(),now())
            """);
        command.Parameters.AddWithValue(owner.OrganizationId);
        command.Parameters.AddWithValue(supplier);
        command.Parameters.AddWithValue(owner.UserId);
        await command.ExecuteNonQueryAsync();
        return supplier;
    }

    private async Task RemoveSupplierAsync(Guid supplier)
    {
        await using var command = fixture.DataSource.CreateCommand("DELETE FROM sourcing.suppliers WHERE id=$1");
        command.Parameters.AddWithValue(supplier);
        await command.ExecuteNonQueryAsync();
    }

    private WebApiTestHost<ApiAssemblyMarker> Host(TestFiles files, CapturedEvents? events = null) =>
        ConfiguredDeskHost.Create(
            fixture.ConnectionString,
            new Dictionary<string, string?> { ["Files:BaseUrl"] = TestFiles.Url },
            files.Register,
            events);

    private static async Task<HttpResponseMessage> SendAsync(
        HttpClient client,
        OrganizationAccess access,
        string route,
        byte[] bytes,
        Guid? supplierId = null,
        CancellationToken token = default)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(bytes), "file", "fixture.png");
        if (route == "media") form.Add(new StringContent("Fixture"), "provenance");
        if (supplierId is { } supplier) form.Add(new StringContent(supplier.ToString()), "supplierId");
        return await client.PostAsync($"/api/organizations/{access.OrganizationId}/{route}", form, token);
    }

    private static async Task<JsonElement> PostAsync(HttpClient client, string path, object body)
    {
        using var response = await client.PostAsJsonAsync(path, body);
        var text = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue(text);
        return JsonDocument.Parse(text).RootElement.GetProperty("data").Clone();
    }

    private static byte[] Png(SKColor color)
    {
        using var bitmap = new SKBitmap(16, 16);
        bitmap.Erase(color);
        using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }
}
