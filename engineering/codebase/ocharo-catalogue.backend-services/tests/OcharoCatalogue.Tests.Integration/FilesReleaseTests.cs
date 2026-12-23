using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Media.Enums;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Services;
using WoD.Sdk.Beta.Be.Files.Urls;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>Releases and images kept in WoD Files: files lost there, checks made together, links issued once.</summary>
public sealed class FilesReleaseTests : IAsyncDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    private readonly FakeTimeProvider clock = new(DateTimeOffset.UtcNow);
    private readonly CatalogueHost host = CatalogueHost.Create(
        new Dictionary<string, string?> { ["Files:BaseUrl"] = TestFiles.Url });
    private readonly MeteredFiles files;
    private readonly WebApplicationFactory<Program> factory;
    private readonly ReleaseSeeder seeder;

    public FilesReleaseTests()
    {
        files = new MeteredFiles(clock);
        factory = files.Under(host, clock);
        seeder = new ReleaseSeeder(factory.Services);
    }

    public async ValueTask DisposeAsync()
    {
        await factory.DisposeAsync();
        await host.DisposeAsync();
    }

    [Fact]
    public async Task Publish_ShouldBeRefused_WhenAnArtifactIsGoneFromFiles()
    {
        await seeder.SeedProductAsync(81);
        var release = await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id);
        await files.DeleteAsync(await FileIdAsync(release, "catalogue.pdf"));

        var refusal = await FluentActions.Awaiting(() => seeder.PublishAsync(release)).Should().ThrowAsync<CatalogueRejection>();

        refusal.Which.StatusCode.Should().Be(400);
        refusal.Which.Message.Should().Contain("Prepare the release again");
    }

    [Fact]
    public async Task Prepare_ShouldRestoreTheArtifact_WhenItsFileWasDeletedInFiles()
    {
        await seeder.SeedProductAsync(81);
        var design = await seeder.SaveDesignAsync();
        var first = await seeder.PrepareAsync(design.Id);
        var fileId = await FileIdAsync(first, "catalogue.pdf");
        await files.DeleteAsync(fileId);

        var second = await seeder.PrepareAsync(design.Id);
        await seeder.PublishAsync(second);
        var asset = await seeder.Releases.PublicAssetAsync("spring", "en", second.Id, "catalogue.pdf", Ct);

        files.Tenant.Model(fileId).DeletedAtUtc.Should().BeNull();
        asset.Location.Should().NotBeNull();
    }

    [Fact]
    public async Task ArtifactStore_ShouldUploadAgain_WhenFilesPurgedTheArtifact()
    {
        await seeder.SeedProductAsync(81);
        var release = await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id);
        var lost = await FileIdAsync(release, "page-cover.png");
        files.Purge(lost);
        await using var scope = factory.Services.CreateAsyncScope();
        var store = scope.ServiceProvider.GetRequiredService<IReleaseAssetStore>();
        var bytes = ReleaseSeeder.Artifacts()["page-cover.png"];

        var stored = await store.StoreAsync([new ReleaseArtifact(Sha(bytes), "image/png", "cover.png", () => new MemoryStream(bytes, false))], Ct);

        stored.Files.Should().ContainSingle().Which.FileId.Should().NotBe(lost);
    }

    [Fact]
    public async Task MediaStore_ShouldUploadAgain_WhenFilesPurgedTheImage()
    {
        var bytes = CatalogueHarness.Png(71);
        await using var scope = factory.Services.CreateAsyncScope();
        var media = scope.ServiceProvider.GetRequiredService<IMediaStore>();
        var lost = (await media.StoreAsync(bytes, Ct)).FileId!;
        files.Purge(lost);

        var missing = await media.CheckAsync(Sha(bytes), Ct);
        var stored = await media.StoreAsync(bytes, Ct);

        missing.Should().Be(MediaCheck.Missing);
        stored.FileId.Should().NotBe(lost);
        (await media.CheckAsync(Sha(bytes), Ct)).Should().Be(MediaCheck.Ok);
    }

    [Fact]
    public async Task Preparation_ShouldCheckImagesTogether_WhenAReleaseHasSeveral()
    {
        await seeder.SeedProductAsync(Enumerable.Range(1, 12).Select(shade => (byte)(shade * 10)).ToArray());
        var design = await seeder.SaveDesignAsync();
        files.Latency = TimeSpan.FromMilliseconds(100);

        await seeder.Releases.PreparationAsync(design.Id, Ct);

        files.PeakChecks.Should().BeInRange(2, 8);
    }

    [Fact]
    public async Task ImageLink_ShouldBeReused_WhileItHasTimeLeft()
    {
        var sha = Sha(CatalogueHarness.Png(72));
        await using var scope = factory.Services.CreateAsyncScope();
        var media = scope.ServiceProvider.GetRequiredService<IMediaStore>();
        await media.StoreAsync(CatalogueHarness.Png(72), Ct);

        var first = (await media.OpenAsync(sha, true, Ct))!.Location;
        clock.Advance(TimeSpan.FromMinutes(9));
        var reused = (await media.OpenAsync(sha, true, Ct))!.Location;
        var original = (await media.OpenAsync(sha, false, Ct))!.Location;
        clock.Advance(TimeSpan.FromMinutes(2));
        var renewed = (await media.OpenAsync(sha, true, Ct))!.Location;

        reused.Should().Be(first);
        original.Should().NotBe(first);
        renewed.Should().NotBe(first);
        files.Links.Should().Be(3);
    }

    [Fact]
    public async Task ImageLink_ShouldBelongToItsHost_WhenAnotherHostReadsTheSameImage()
    {
        await using var other = files.Under(host, clock);
        await using var scope = factory.Services.CreateAsyncScope();
        await using var otherScope = other.Services.CreateAsyncScope();
        var media = scope.ServiceProvider.GetRequiredService<IMediaStore>();
        var sha = (await media.StoreAsync(CatalogueHarness.Png(73), Ct)).Sha256;

        var first = (await media.OpenAsync(sha, true, Ct))!.Location;
        var second = (await otherScope.ServiceProvider.GetRequiredService<IMediaStore>().OpenAsync(sha, true, Ct))!.Location;

        second.Should().NotBe(first);
        files.Links.Should().Be(2);
    }

    [Fact]
    public async Task PagePreview_ShouldLinkToASmallImage_WhenTheReleaseIsInFiles()
    {
        await seeder.SeedProductAsync(81);
        var release = await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id);
        await seeder.PublishAsync(release);
        using var client = CatalogueSignIn.CreateClient(factory, null);
        var fileId = await FileIdAsync(release, "page-cover.png");

        using var response = await client.GetAsync(
            $"/api/public/catalogue/editions/spring/assets/page-cover.png/preview?locale=en&release={release.Id}");

        response.Headers.Location!.AbsoluteUri.Should().StartWith($"{TestFiles.Url}f/{fileId}?w=900");
        response.Headers.Location.AbsoluteUri.Should().NotContain("attachment");
        response.Headers.CacheControl?.NoStore.Should().BeTrue();
    }

    [Fact]
    public async Task PrepareRoute_ShouldTakeOneReleaseAtATime_WhenTwoArriveTogether()
    {
        await seeder.SeedProductAsync(81);
        var spring = await seeder.SaveDesignAsync();
        var autumn = await seeder.SaveDesignAsync("autumn");
        using var client = CatalogueSignIn.CreateClient(factory, CatalogueSignIn.Owner);
        using var springForm = await FormAsync(spring.Id, 60);
        using var autumnForm = await FormAsync(autumn.Id, 160);
        files.Latency = TimeSpan.FromMilliseconds(150);

        var responses = await Task.WhenAll(
            client.PostAsync($"/api/catalogue/designs/{spring.Id}/prepare", springForm),
            client.PostAsync($"/api/catalogue/designs/{autumn.Id}/prepare", autumnForm));

        responses.Should().OnlyContain(response => response.IsSuccessStatusCode);
        files.PeakUploads.Should().Be(1);
    }

    private static string Sha(byte[] bytes)
    {
        return Convert.ToHexStringLower(SHA256.HashData(bytes));
    }

    private async Task<string> FileIdAsync(CataloguePreparedRelease release, string asset)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var designs = scope.ServiceProvider.GetRequiredService<IDesignRepository>();
        return (await designs.ReleaseFileAsync(release.Assets[asset], Ct))!.FileId;
    }

    // Each form has a page image of its own, so both releases have something to upload.
    private async Task<MultipartFormDataContent> FormAsync(Guid designId, byte shade)
    {
        var preparation = JsonSerializer.SerializeToElement(
            await seeder.Releases.PreparationAsync(designId, Ct),
            CatalogueJson.Options);
        var metadata = new { expectedRevision = 1, fingerprint = preparation.GetProperty("fingerprint").GetString() };
        var form = new MultipartFormDataContent
        {
            { new StringContent(JsonSerializer.Serialize(metadata)), "metadata" },
        };
        var artifacts = ReleaseSeeder.Artifacts();
        artifacts["page-cover.png"] = CatalogueHarness.Png(shade, 1240, 1754);
        foreach (var (name, bytes) in artifacts)
        {
            form.Add(new ByteArrayContent(bytes), "files", name);
        }

        return form;
    }
}
