using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using AwesomeAssertions;
using BrandWorkspace.Api;
using BrandWorkspace.Application.Access.Models;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using SkiaSharp;
using WoD.Sdk.Beta.Be.Files.References;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Testing;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>Deleted supplier media lets go of its WoD Files copy, and a run without Files says so.</summary>
public sealed class SourcingFileStoreTests(PreparationDatabaseFixture fixture)
    : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task Delete_ShouldReleaseTheFilesCopy_AndAReuploadShouldHoldItAgain()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        await using var host = Host(files);
        using var client = await fixture.LoginAsync(host, owner);
        var sourcing = Sourcing(owner);
        var bytes = Png(SKColors.Teal);
        var reference = new FileReference(
            "desk.sourcing-media",
            $"{owner.OrganizationId:D}/{Convert.ToHexStringLower(SHA256.HashData(bytes))}");

        var mediaId = await UploadAsync(client, sourcing, bytes);
        var fileId = files.Of("desk").Single().Id.ToString();
        files.ReferencesOf(fileId).Should().Contain(reference);

        files.Outage = AppErrorFactory.ExternalUnavailable("Files is down.");
        using (var refused = await client.DeleteAsync($"{sourcing}/media/{mediaId}?expectedRevision=1"))
            refused.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        files.Outage = null;
        using (var kept = await client.GetAsync($"{sourcing}/media/{mediaId}/content"))
            kept.StatusCode.Should().Be(HttpStatusCode.Redirect, "a file Desk could not release keeps its row");

        using (var deleted = await client.DeleteAsync($"{sourcing}/media/{mediaId}?expectedRevision=1"))
            deleted.StatusCode.Should().Be(HttpStatusCode.OK, await deleted.Content.ReadAsStringAsync());
        files.ReferencesOf(fileId).Should().BeEmpty("the sweep takes an unreferenced original, GPS data and all");

        var again = await UploadAsync(client, sourcing, bytes);
        files.ReferencesOf(fileId).Should().Contain(reference);
        using var content = await client.GetAsync($"{sourcing}/media/{again}/content");
        content.StatusCode.Should().Be(HttpStatusCode.Redirect);
    }

    [Fact]
    public async Task Delete_ShouldFinish_WhenThePersonLeavesAfterFilesLetGo()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        await using var host = Host(files);
        using var client = await fixture.LoginAsync(host, owner);
        var sourcing = Sourcing(owner);
        var mediaId = await UploadAsync(client, sourcing, Png(SKColors.Coral));
        var fileId = files.Of("desk").Single().Id.ToString();
        using var browser = new CancellationTokenSource();
        files.Released = async () =>
        {
            await browser.CancelAsync();
            // The host hears of the closed connection before Files' answer reaches it.
            await Task.Delay(300);
        };

        var delete = () => client.DeleteAsync($"{sourcing}/media/{mediaId}?expectedRevision=1", browser.Token);
        await delete.Should().ThrowAsync<OperationCanceledException>();

        files.ReferencesOf(fileId).Should().BeEmpty();
        var answer = HttpStatusCode.OK;
        for (var attempt = 0; attempt < 40 && answer != HttpStatusCode.NotFound; attempt++)
        {
            await Task.Delay(100);
            using var content = await client.GetAsync($"{sourcing}/media/{mediaId}/content");
            answer = content.StatusCode;
        }
        answer.Should().Be(HttpStatusCode.NotFound, "a row without its file would lose the photo to the sweep");
    }

    [Fact]
    public async Task DuplicateUpload_ShouldHoldTheFileAgain_WhenItsReferenceIsMissing()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        await using var host = Host(files);
        using var client = await fixture.LoginAsync(host, owner);
        var sourcing = Sourcing(owner);
        var bytes = Png(SKColors.Plum);
        var first = await UploadAsync(client, sourcing, bytes);
        var file = files.Of("desk").Single();
        var reference = files.ReferencesOf(file.Id.ToString()).Single();
        // What a crash between Files' answer and the commit of a delete leaves: the row, without its reference.
        await files.DetachAsync(file.Id, reference);

        var again = await UploadAsync(client, sourcing, bytes);

        again.Should().Be(first);
        files.ReferencesOf(file.Id.ToString()).Should().Equal(reference);
        files.Uploads.Should().Be(1, "the bytes are in Files already");
    }

    [Fact]
    public async Task FileOnlyRows_ShouldAnswer503_WhenTheRunDoesNotReachFiles()
    {
        var owner = await fixture.CreateOwnerAsync();
        var files = new TestFiles();
        var organization = $"/api/organizations/{owner.OrganizationId}";
        var sourcing = Sourcing(owner);
        var image = Png(SKColors.Olive);
        Guid preparationMedia, sourcingMedia;
        string slug, sha;
        await using (var on = Host(files))
        {
            using var client = await fixture.LoginAsync(on, owner);
            var brand = (await Data(await client.PostAsJsonAsync(
                $"{organization}/brands",
                new { name = "Files-off fixture", timeZone = "UTC" }))).GetProperty("id").GetGuid();
            using var form = new MultipartFormDataContent();
            form.Add(new ByteArrayContent(image), "file", "fixture.png");
            form.Add(new StringContent("Generated test pixels"), "provenance");
            preparationMedia = (await Data(await client.PostAsync($"{organization}/media", form)))
                .GetProperty("id")
                .GetGuid();
            sha = Convert.ToHexStringLower(SHA256.HashData(image));
            slug = "off-" + Guid.NewGuid().ToString("N");
            var commerce = $"{organization}/brands/{brand}/commerce";
            await Data(await client.PutAsJsonAsync(commerce, new
            {
                expectedRevision = 0,
                snapshot = new { slug, identity = new { name = "Files-off fixture" } },
            }));
            var attached = await Data(await client.PostAsJsonAsync($"{commerce}/media", new
            {
                expectedRevision = 1,
                mediaId = preparationMedia,
                provenance = new { kind = "photo", approvedForPublication = true },
            }));
            var snapshot = JsonSerializer.Serialize(attached.GetProperty("snapshot"));
            var withLogo = System.Text.Json.Nodes.JsonNode.Parse(snapshot)!;
            withLogo["logos"] = JsonSerializer.SerializeToNode(new Dictionary<string, object>
            {
                ["master"] = new
                {
                    id = "logo-1",
                    variant = "master",
                    sha256 = sha,
                    fileName = "logo.png",
                    contentType = "image/png",
                    byteLength = image.Length,
                    width = 4,
                    height = 4,
                    hasPreview = false,
                    status = "approved",
                    createdAtUtc = DateTimeOffset.UtcNow,
                },
            });
            await Data(await client.PutAsJsonAsync(commerce, new { expectedRevision = 2, snapshot = withLogo }));
            await Data(await client.PostAsJsonAsync(
                $"{commerce}/releases",
                new { expectedRevision = 3, note = "Logo" }));
            sourcingMedia = await UploadAsync(client, sourcing, Png(SKColors.Peru));
        }

        await using var off = Host(null);
        using var later = await fixture.LoginAsync(off, owner);
        using var anonymous = DeskTestHost.CreateClient(off);
        using var preparation = await later.GetAsync($"{organization}/media/{preparationMedia}/content");
        preparation.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        using var published = await anonymous.GetAsync($"/api/public/v1/brands/{slug}/media/{sha}");
        published.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        using var supplier = await later.GetAsync($"{sourcing}/media/{sourcingMedia}/content");
        supplier.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        using var deletion = await later.DeleteAsync($"{sourcing}/media/{sourcingMedia}?expectedRevision=1");
        deletion.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable, "the Files copy cannot be released");
    }

    private WebApiTestHost<ApiAssemblyMarker> Host(TestFiles? files)
    {
        var configuration = new Dictionary<string, string?>
        {
            ["ConnectionStrings:Database"] = fixture.ConnectionString,
            ["AllowedHosts"] = "localhost;127.0.0.1",
            ["Files:BaseUrl"] = files is null ? null : TestFiles.Url,
        };
        var factory = new WebApiTestHost<ApiAssemblyMarker>
        {
            ConfigureHostHook = builder => builder.UseEnvironment(Environments.Development).UseIdentitySettings(),
            ConfigureServicesHook = services =>
            {
                DeskTestHost.Use(services);
                files?.Register(services);
            },
            ConfigureConfigurationHook = builder => builder.AddInMemoryCollection(configuration),
        };
        factory.Clock.SetUtcNow(DateTimeOffset.UtcNow);
        return factory;
    }

    private static string Sourcing(OrganizationAccess access) =>
        $"/api/organizations/{access.OrganizationId}/sourcing";

    private static async Task<Guid> UploadAsync(HttpClient client, string sourcing, byte[] bytes)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(bytes), "file", "fixture.png");
        return (await Data(await client.PostAsync($"{sourcing}/media", form)))
            .GetProperty("media")
            .GetProperty("id")
            .GetGuid();
    }

    private static async Task<JsonElement> Data(HttpResponseMessage response)
    {
        using (response)
        {
            var body = await response.Content.ReadAsStringAsync();
            response.StatusCode.Should().Be(HttpStatusCode.OK, body);
            return JsonDocument.Parse(body).RootElement.GetProperty("data").Clone();
        }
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
