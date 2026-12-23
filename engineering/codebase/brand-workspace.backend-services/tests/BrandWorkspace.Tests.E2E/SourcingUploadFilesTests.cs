using System.Net;
using System.Text.Json;
using AwesomeAssertions;
using BrandWorkspace.Api;
using BrandWorkspace.Application.Access.Models;
using SkiaSharp;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Testing;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>What a supplier upload leaves in WoD Files when it is refused, and says while Files is down.</summary>
public sealed class SourcingUploadFilesTests(PreparationDatabaseFixture fixture)
    : IClassFixture<PreparationDatabaseFixture>
{
    private static readonly AppError Down = AppErrorFactory.ExternalUnavailable("Files is down.");

    [Fact]
    public async Task UnknownSupplier_ShouldBeRefusedBeforeFilesHoldsAnything()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        await using var host = Host(files);
        using var client = await fixture.LoginAsync(host, owner);
        var bytes = Png(SKColors.Teal);

        using var refused = await SendAsync(client, owner, bytes, Guid.NewGuid());

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await refused.Content.ReadAsStringAsync()).Should().Contain("Choose a supplier from this organization.");
        files.Of("desk").Should().BeEmpty("no record would ever release it");
        using var stored = await SendAsync(client, owner, bytes);
        stored.StatusCode.Should().Be(HttpStatusCode.OK, await stored.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task StoredFile_ShouldBeAnswered_WhileFilesIsDown()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        var events = new CapturedEvents();
        await using var host = Host(files, events);
        using var client = await fixture.LoginAsync(host, owner);
        var bytes = Png(SKColors.Plum);
        var first = await UploadAsync(client, owner, bytes);
        var file = files.Of("desk").Single();
        var reference = files.ReferencesOf(file.Id.ToString()).Single();
        await files.DetachAsync(file.Id, reference);
        files.Outage = Down;

        var again = await UploadAsync(client, owner, bytes);
        using var fresh = await SendAsync(client, owner, Png(SKColors.Olive));

        again.Id.Should().Be(first.Id);
        again.Duplicate.Should().BeTrue();
        fresh.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable, "new bytes have nowhere to go");
        events.Of(8360).Should().ContainSingle();
        files.Outage = null;
        await UploadAsync(client, owner, bytes);
        files.ReferencesOf(file.Id.ToString()).Should().Equal([reference], "the next upload takes it again");
    }

    [Fact]
    public async Task StoredFile_ShouldBeAnswered_WhenFilesNeverAnswers()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        await using var host = Host(files);
        using var client = await fixture.LoginAsync(host, owner);
        var bytes = Png(SKColors.Coral);
        var first = await UploadAsync(client, owner, bytes);
        var asked = new TaskCompletionSource();
        files.Attaching = token =>
        {
            asked.TrySetResult();
            return Task.Delay(Timeout.Infinite, token);
        };

        var upload = UploadAsync(client, owner, bytes);
        await asked.Task.WaitAsync(TimeSpan.FromSeconds(20));
        host.Clock.Advance(TimeSpan.FromSeconds(10));

        (await upload.WaitAsync(TimeSpan.FromSeconds(20))).Id.Should().Be(first.Id);
    }

    [Fact]
    public async Task StoredFile_ShouldNotBeAnswered_WhenFilesLostIt()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        await using var host = Host(files);
        using var client = await fixture.LoginAsync(host, owner);
        var bytes = Png(SKColors.Peru);
        await UploadAsync(client, owner, bytes);
        files.Outage = AppErrorFactory.NotFound("No such file.");

        using var refused = await SendAsync(client, owner, bytes);

        refused.StatusCode.Should().Be(HttpStatusCode.NotFound, "the row has no bytes behind it any more");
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
        byte[] bytes,
        Guid? supplierId = null)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(bytes), "file", "fixture.png");
        if (supplierId is { } supplier) form.Add(new StringContent(supplier.ToString()), "supplierId");
        return await client.PostAsync($"/api/organizations/{access.OrganizationId}/sourcing/media", form);
    }

    private static async Task<(Guid Id, bool Duplicate)> UploadAsync(
        HttpClient client,
        OrganizationAccess access,
        byte[] bytes)
    {
        using var response = await SendAsync(client, access, bytes);
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.Should().Be(HttpStatusCode.OK, body);
        var data = JsonDocument.Parse(body).RootElement.GetProperty("data");
        return (data.GetProperty("media").GetProperty("id").GetGuid(), data.GetProperty("duplicate").GetBoolean());
    }

    private static byte[] Png(SKColor color)
    {
        using var bitmap = new SKBitmap(4, 4);
        bitmap.Erase(color);
        using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }
}
