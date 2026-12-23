using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using BrandWorkspace.Api;
using WoD.Sdk.Beta.Be.Testing;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>A brand's files WoD Files took end with their rows, though the caller left between two of them.</summary>
public sealed class LeftBrandMediaTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public async Task CallerWhoLeavesABuyerEdition_ShouldLeaveARowBehindEveryFile(int leavesAtFile)
    {
        var files = new TestFiles();
        await using var host = Host(files);
        var shop = await CommerceShop.OpenAsync(fixture, host);
        var design = await shop.DesignAsync("season", "en", pdf: true);
        using var caller = new CancellationTokenSource();
        var taken = 0;
        files.Attaching = token => ++taken == leavesAtFile ? LeaveAsync(caller, token) : Task.CompletedTask;

        var attach = () => shop.AttachAsync(design, 1, pdf: true, caller.Token);
        await attach.Should().ThrowAsync<OperationCanceledException>();

        await WaitForRevisionAsync(shop, 2);
        files.Of("desk").Should().HaveCount(2, "the PDF and the page's PNG");
        (await FileIdsAsync(shop)).Should().BeEquivalentTo(files.Of("desk").Select(file => file.Id.ToString()));
        (await shop.DraftAsync()).GetProperty("snapshot").GetProperty("catalogueEditions").GetArrayLength()
            .Should().Be(1);
    }

    [Fact]
    public async Task CallerWhoLeavesAPhotoTakenFromTheLibrary_ShouldLeaveARowBehindItsReference()
    {
        var files = new TestFiles();
        await using var host = Host(files);
        var shop = await CommerceShop.OpenAsync(fixture, host);
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(ConfiguredDeskHost.Png()), "file", "photo.png");
        form.Add(new StringContent("Fixture"), "provenance");
        var media = (await CommerceShop.DataAsync(
            await shop.Client.PostAsync($"/api/organizations/{shop.Owner.OrganizationId}/media", form)))
            .GetProperty("id").GetGuid();
        using var caller = new CancellationTokenSource();
        files.Attaching = token => LeaveAsync(caller, token);

        var attach = () => shop.Client.PostAsJsonAsync(
            $"{shop.Path}/media",
            new { expectedRevision = 1, mediaId = media, provenance = new { kind = "photo" } },
            caller.Token);
        await attach.Should().ThrowAsync<OperationCanceledException>();

        await WaitForRevisionAsync(shop, 2);
        (await FileIdsAsync(shop)).Should().Equal(files.Of("desk").Single().Id.ToString());
    }

    [Fact]
    public async Task CallerWhoLeftBeforeTheFirstFile_ShouldLeaveNothing()
    {
        var files = new TestFiles();
        await using var host = Host(files);
        var shop = await CommerceShop.OpenAsync(fixture, host);
        var design = await shop.DesignAsync("season", "en", pdf: true);

        var attach = () => shop.AttachAsync(design, 1, pdf: true, new CancellationToken(true));
        await attach.Should().ThrowAsync<OperationCanceledException>();

        files.Of("desk").Should().BeEmpty();
        (await shop.DraftAsync()).GetProperty("revision").GetInt32().Should().Be(1);
    }

    /// <summary>Hangs up once Files holds the file, and lets the request notice it when it still listens.</summary>
    private static async Task LeaveAsync(CancellationTokenSource caller, CancellationToken request)
    {
        await caller.CancelAsync();
        await Task.WhenAny(Task.Delay(TimeSpan.FromSeconds(1), request));
    }

    private static async Task WaitForRevisionAsync(CommerceShop shop, int revision)
    {
        JsonElement draft = await shop.DraftAsync();
        for (var attempt = 0; attempt < 100 && draft.GetProperty("revision").GetInt32() < revision; attempt++)
        {
            await Task.Delay(100);
            draft = await shop.DraftAsync();
        }
        draft.GetProperty("revision").GetInt32().Should().Be(revision, "the work ends without its caller");
    }

    private async Task<List<string>> FileIdsAsync(CommerceShop shop)
    {
        await using var command = fixture.DataSource.CreateCommand(
            "SELECT file_id FROM commerce.media WHERE brand_id=$1");
        command.Parameters.AddWithValue(shop.Brand);
        await using var reader = await command.ExecuteReaderAsync();
        var ids = new List<string>();
        while (await reader.ReadAsync()) ids.Add(reader.GetString(0));
        return ids;
    }

    private WebApiTestHost<ApiAssemblyMarker> Host(TestFiles files) => ConfiguredDeskHost.Create(
        fixture.ConnectionString,
        new Dictionary<string, string?> { ["Files:BaseUrl"] = TestFiles.Url },
        files.Register);
}
