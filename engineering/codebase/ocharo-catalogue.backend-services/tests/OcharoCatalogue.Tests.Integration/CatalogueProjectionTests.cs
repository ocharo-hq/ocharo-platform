using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>The gallery and the editions list say what the stored documents say, though neither loads them.</summary>
public sealed class CatalogueProjectionTests : IAsyncDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private readonly ReleaseSeeder seeder;

    public CatalogueProjectionTests()
    {
        seeder = new ReleaseSeeder(host.Factory.Services);
    }

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Fact]
    public async Task Gallery_ShouldCountActivePagesOnly_WhenSomeAreOff()
    {
        await seeder.SeedProductAsync(81);
        var snapshot = JsonNode.Parse(ReleaseSeeder.Snapshot().GetRawText())!;
        var web = snapshot["catalogue"]!["web"]!["pages"]!.AsArray();
        web.Add(Changed(web[0]!, "two", false));
        web.Add(Changed(web[0]!, "three", true));
        var pdf = snapshot["pages"]!.AsArray();
        pdf.Add(Changed(pdf[0]!, "back", false));
        snapshot["catalogue"]!["outputs"]!["pdf"] = false;
        snapshot["catalogue"]!["isActive"] = false;
        snapshot["catalogue"]!["description"] = "";
        var saved = await seeder.Designs.SaveAsync(null, new CatalogueDesignInput("Весна", Json(snapshot)), Ct);

        var card = (await seeder.Designs.ListAsync(false, Ct)).Should().ContainSingle().Subject;

        card.Should().Be(new CatalogueDesignSummary(
            saved.Id,
            "Весна",
            1,
            false,
            card.CreatedAtUtc,
            card.UpdatedAtUtc,
            "en",
            new CatalogueDesignSummaryMetadata(
                "spring",
                "",
                false,
                new CatalogueOutputs(true, false),
                new CatalogueWebSummary("grid", 2),
                1)));
        card.UpdatedAtUtc.Should().BeCloseTo(saved.UpdatedAtUtc, TimeSpan.FromMilliseconds(1));
    }

    [Fact]
    public async Task Gallery_ShouldListTheLastUpdatedFirst_AndArchivedOnesOnlyWhenAsked()
    {
        await seeder.SeedProductAsync(81);
        var first = await seeder.SaveDesignAsync("first");
        var second = await seeder.SaveDesignAsync("second");
        await seeder.SaveDesignAsync("first", id: first.Id, expectedRevision: 1);
        await seeder.Designs.ArchiveAsync(second.Id, 1, Ct);

        var live = await seeder.Designs.ListAsync(false, Ct);
        var all = await seeder.Designs.ListAsync(true, Ct);

        live.Select(card => (card.Id, card.Revision)).Should().Equal((first.Id, 2));
        all.Select(card => (card.Id, card.Archived)).Should().Equal((second.Id, true), (first.Id, false));
    }

    [Fact]
    public async Task Editions_ShouldNameTheirLanguagesAndOutputs_WhenACatalogueHasSeveral()
    {
        await seeder.SeedProductAsync(81);
        var english = await PublishAsync("spring", "en");
        await PublishAsync("spring", "fr");
        await PublishAsync("autumn", "fr");
        await seeder.PrepareAsync((await seeder.SaveDesignAsync("draft")).Id);

        var editions = await seeder.Releases.PublicListAsync("en", Ct);
        var none = await seeder.Releases.PublicListAsync("uz", Ct);

        var edition = editions.Should().ContainSingle().Subject;
        edition.Id.Should().Be(english);
        (edition.Slug, edition.Title, edition.Description, edition.Locale).Should().Be(("spring", "Spring", "Spring selection", "en"));
        (edition.HasWeb, edition.HasPdf).Should().Be((true, true));
        edition.AvailableLocales.Should().BeEquivalentTo("en", "fr");
        none.Should().BeEmpty();
    }

    [Fact]
    public async Task Editions_ShouldStillList_WhenAProductTextHoldsANul()
    {
        await seeder.SeedProductAsync(81);
        await DescribeAsync("Silk\0 \\u0000 \\");

        var id = await PublishAsync("spring", "en");

        (await seeder.Releases.PublicListAsync("en", Ct)).Should().ContainSingle(edition => edition.Id == id && edition.HasWeb);
    }

    private static JsonNode Changed(JsonNode page, string id, bool isActive)
    {
        var copy = page.DeepClone();
        copy["id"] = id;
        copy["isActive"] = isActive;
        return copy;
    }

    private static JsonElement Json(JsonNode node)
    {
        return JsonSerializer.SerializeToElement(node, CatalogueJson.Options);
    }

    private async Task<Guid> PublishAsync(string slug, string locale)
    {
        var release = await seeder.PrepareAsync((await seeder.SaveDesignAsync(slug, locale)).Id);
        await seeder.PublishAsync(release);
        return release.Id;
    }

    private async Task DescribeAsync(string description)
    {
        await using var scope = host.Factory.Services.CreateAsyncScope();
        var repository = scope.ServiceProvider.GetRequiredService<ICatalogueRepository>();
        var stored = (await repository.FindProductAsync(ReleaseSeeder.ProductId, Ct))!;
        var product = CatalogueJson.Read<ProductDocument>(stored.Json);
        var described = product with
        {
            Locales = product.Locales with { En = product.Locales.En with { Description = description } },
        };
        await repository.UpdateProductAsync(
            ProductProjections.ToRecord(described, 2, stored.CreatedAt, stored.UpdatedAt),
            1,
            "Described",
            Ct);
    }
}
