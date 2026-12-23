using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using OcharoCatalogue.Persistence;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>Who may read a product image, and what keeps it, once the feed serves releases.</summary>
public sealed class ProductReleaseImageTests : IAsyncLifetime
{
    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private HttpClient owner = null!;
    private HttpClient visitor = null!;
    private CatalogueEdits edits = null!;
    private string[] images = [];

    public async Task InitializeAsync()
    {
        var stored = await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81, 82);
        images = stored.Select(image => image.Sha256).ToArray();
        owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        visitor = CatalogueSignIn.CreateClient(host.Factory, null);
        edits = new CatalogueEdits(owner);
    }

    public async Task DisposeAsync()
    {
        owner.Dispose();
        visitor.Dispose();
        await host.DisposeAsync();
    }

    [Fact]
    public async Task Image_ShouldBePublic_OnlyWhileTheLiveReleaseShowsIt()
    {
        var saved = await StatusesAsync();
        await owner.PublishProductsAsync();
        var published = await StatusesAsync();
        await edits.SaveProductAsync(product => product["media"]!.AsArray().RemoveAt(1));
        var dropped = await StatusesAsync();
        var second = await owner.PublishProductsAsync();
        var republished = await StatusesAsync();
        await owner.DataAsync(HttpMethod.Post, $"/api/catalogue/releases/{second.Text("id")}/withdraw", new { reason = "Tested" });
        var withdrawn = await StatusesAsync();

        saved.Should().Equal([HttpStatusCode.NotFound, HttpStatusCode.NotFound], "nobody approved it yet");
        published.Should().Equal(HttpStatusCode.OK, HttpStatusCode.OK);
        dropped.Should().Equal([HttpStatusCode.OK, HttpStatusCode.OK], "the site still shows it");
        republished.Should().Equal(HttpStatusCode.OK, HttpStatusCode.NotFound);
        withdrawn.Should().Equal(HttpStatusCode.NotFound, HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Image_ShouldNotBeDeletable_WhileAReleaseNamesIt()
    {
        await owner.PublishProductsAsync();
        await edits.SaveProductAsync(product => product["media"]!.AsArray().RemoveAt(1));
        await using var scope = host.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<OcharoCatalogueDbContext>();

        var deleting = () => db.MediaBlobs.Where(blob => blob.Sha256 == images[1]).ExecuteDeleteAsync();

        (await deleting.Should().ThrowAsync<PostgresException>()).Which.ConstraintName.Should().Be("fk_product_release_images_media");
        (await visitor.GetAsync($"/api/catalogue/media/{images[1]}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Publish_ShouldNameTheProduct_WhenAnImageItAddsIsGone()
    {
        await owner.PublishProductsAsync();
        await using (var scope = host.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<OcharoCatalogueDbContext>();
            var row = await db.Products.SingleAsync();
            row.Json = row.Json.Replace(images[1], new string('a', 64), StringComparison.Ordinal);
            await db.SaveChangesAsync();
        }

        var changes = await owner.DataAsync("/api/catalogue/releases/changes");
        var body = new { fingerprint = changes.Text("fingerprint"), note = "Reviewed" };
        var problem = await owner.ProblemAsync(HttpStatusCode.BadRequest, HttpMethod.Post, "/api/catalogue/releases", body);

        problem.Text("detail").Should().Contain(ReleaseSeeder.ProductId).And.Contain("missing or damaged");
        (await owner.DataAsync("/api/catalogue/releases")).GetArrayLength().Should().Be(1);
    }

    private async Task<HttpStatusCode[]> StatusesAsync()
    {
        var statuses = new List<HttpStatusCode>();
        foreach (var image in images)
        {
            using var answer = await visitor.GetAsync($"/api/catalogue/media/{image}/preview");
            statuses.Add(answer.StatusCode);
        }

        return [.. statuses];
    }
}
