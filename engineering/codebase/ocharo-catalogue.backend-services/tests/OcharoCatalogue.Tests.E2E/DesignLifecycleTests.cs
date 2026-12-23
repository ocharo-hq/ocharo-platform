using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>A design restored from the archive, one published in two languages, and one whose file was lost.</summary>
public sealed class DesignLifecycleTests : IAsyncDisposable
{
    private const string Edition = "/api/public/catalogue/editions/spring";

    private readonly CatalogueHost host = CatalogueHost.Create(
        new Dictionary<string, string?> { ["Files:BaseUrl"] = TestFiles.Url });

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Fact]
    public async Task Restore_ShouldBringTheDesignBackUnpublished_WhenItWasArchived()
    {
        await using var factory = new MeteredFiles().Under(host);
        var seeder = new ReleaseSeeder(factory.Services);
        await seeder.SeedProductAsync(81);
        var design = await seeder.SaveDesignAsync();
        var release = await seeder.PrepareAsync(design.Id);
        await seeder.PublishAsync(release);
        await seeder.Designs.ArchiveAsync(design.Id, 1, CancellationToken.None);
        using var client = CatalogueSignIn.CreateClient(factory, CatalogueSignIn.Owner);
        var address = $"/api/catalogue/designs/{design.Id}/restore";

        using var stale = await client.PostAsJsonAsync(address, new { expectedRevision = 1 });
        using var restored = await client.PostAsJsonAsync(address, new { expectedRevision = 2 });
        using var again = await client.PostAsJsonAsync(address, new { expectedRevision = 3 });
        using var unknown = await client.PostAsJsonAsync(
            $"/api/catalogue/designs/{Guid.NewGuid()}/restore",
            new { expectedRevision = 1 });
        using var edition = await client.GetAsync($"{Edition}?locale=en&release={release.Id}");
        var body = (await restored.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("data");

        stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
        restored.StatusCode.Should().Be(HttpStatusCode.OK);
        body.GetProperty("revision").GetInt32().Should().Be(3);
        again.StatusCode.Should().Be(HttpStatusCode.Conflict);
        unknown.StatusCode.Should().Be(HttpStatusCode.NotFound);
        edition.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await seeder.Designs.ListAsync(false, CancellationToken.None)).Should().ContainSingle();
        (await seeder.Designs.RevisionsAsync(design.Id, CancellationToken.None)).Should().HaveCount(3);
    }

    [Fact]
    public async Task Restore_ShouldBeRefused_WhenAnotherDesignTookTheSlug()
    {
        await using var factory = new MeteredFiles().Under(host);
        var seeder = new ReleaseSeeder(factory.Services);
        await seeder.SeedProductAsync(81);
        var design = await seeder.SaveDesignAsync();
        await seeder.Designs.ArchiveAsync(design.Id, 1, CancellationToken.None);
        await seeder.SaveDesignAsync();
        using var client = CatalogueSignIn.CreateClient(factory, CatalogueSignIn.Owner);

        using var response = await client.PostAsJsonAsync(
            $"/api/catalogue/designs/{design.Id}/restore",
            new { expectedRevision = 2 });

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Publish_ShouldKeepOtherLanguagesPublic_WhenTheDesignIsPublishedInAnother()
    {
        await using var factory = new MeteredFiles().Under(host);
        var seeder = new ReleaseSeeder(factory.Services);
        await seeder.SeedProductAsync(81);
        var design = await seeder.SaveDesignAsync(locale: "en");
        await seeder.PublishAsync(await seeder.PrepareAsync(design.Id));
        await seeder.SaveDesignAsync(locale: "fr", id: design.Id, expectedRevision: 1);
        await seeder.PublishAsync(await seeder.PrepareAsync(design.Id, 2));
        using var client = CatalogueSignIn.CreateClient(factory, null);

        using var english = await client.GetAsync($"{Edition}?locale=en");
        using var french = await client.GetAsync($"{Edition}?locale=fr");
        var own = (await client.GetFromJsonAsync<JsonElement>(Edition)).GetProperty("data");
        await seeder.SaveDesignAsync("summer", "fr", design.Id, 2);
        await seeder.PublishAsync(await seeder.PrepareAsync(design.Id, 3));
        using var renamed = await client.GetAsync($"{Edition}?locale=fr");
        using var kept = await client.GetAsync($"{Edition}?locale=en");

        english.StatusCode.Should().Be(HttpStatusCode.OK);
        french.StatusCode.Should().Be(HttpStatusCode.OK);
        own.GetProperty("locale").GetString().Should().Be("fr");
        own.GetProperty("availableLocales").GetArrayLength().Should().Be(2);
        renamed.StatusCode.Should().Be(HttpStatusCode.NotFound);
        kept.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Prepare_ShouldReplaceTheLostFile_WhenFilesPurgedIt()
    {
        var files = new MeteredFiles();
        await using var factory = files.Under(host);
        var seeder = new ReleaseSeeder(factory.Services);
        await seeder.SeedProductAsync(81);
        var design = await seeder.SaveDesignAsync();
        var first = await seeder.PrepareAsync(design.Id);
        await using var scope = factory.Services.CreateAsyncScope();
        var designs = scope.ServiceProvider.GetRequiredService<IDesignRepository>();
        var lost = (await designs.ReleaseFileAsync(first.Assets["catalogue.pdf"], CancellationToken.None))!.FileId;
        files.Purge(lost);

        await seeder.PublishAsync(await seeder.PrepareAsync(design.Id));
        var kept = await designs.ReleaseFileAsync(first.Assets["catalogue.pdf"], CancellationToken.None);

        kept!.FileId.Should().NotBe(lost);
    }
}
