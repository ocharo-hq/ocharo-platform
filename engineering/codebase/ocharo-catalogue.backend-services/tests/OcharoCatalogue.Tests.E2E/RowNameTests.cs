using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>The names a list row carries, so a product named in any content language is named in every list.</summary>
public sealed class RowNameTests : IAsyncDisposable
{
    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Theory]
    [InlineData("/api/catalogue/products")]
    [InlineData("/api/catalogue/products/stock")]
    public async Task ProductRow_ShouldNameTheProductInEveryLanguageThatHasAName_WhenRead(string path)
    {
        var named = new ProductLocale("draft", "معطف", null, null, null);
        await SeedAsync(new ProductLocales(ProductLocale.Empty(), ProductFixtures.Approved("Жилет"), ProductFixtures.Approved(" "))
        {
            Additional = new Dictionary<string, ProductLocale>
            {
                ["ar"] = named,
                ["fr"] = ProductFixtures.Approved("Gilet"),
                ["de"] = ProductLocale.Empty(),
            },
        });
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Viewer);

        var row = (await client.DataAsync(path))[0];

        Names(row).Should().BeEquivalentTo(new Dictionary<string, string> { ["ru"] = "Жилет", ["fr"] = "Gilet", ["ar"] = "معطف" });
        row.Text("nameRu").Should().Be("Жилет");
        row.Text("nameUz").Should().BeNull();
    }

    [Fact]
    public async Task CollectionRow_ShouldNameTheCollectionInTheSameShape_WhenRead()
    {
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Editor);
        await client.DataAsync(HttpMethod.Post, "/api/catalogue/collections", new { id = "spring", names = new { uz = "Bahor", en = "Spring" } });

        var row = (await client.DataAsync("/api/catalogue/collections"))[0];

        Names(row).Should().BeEquivalentTo(new Dictionary<string, string> { ["uz"] = "Bahor", ["en"] = "Spring" });
        row.GetProperty("document").GetProperty("names").Text("uz").Should().Be("Bahor");
    }

    private static Dictionary<string, string> Names(JsonElement row)
    {
        return row.TryGetProperty("names", out var names)
            ? names.EnumerateObject().ToDictionary(name => name.Name, name => name.Value.GetString()!)
            : [];
    }

    private async Task SeedAsync(ProductLocales locales)
    {
        await using var scope = host.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ICatalogueRepository>().InsertProductAsync(
            ProductProjections.ToRecord(ProductFixtures.Ready() with { Locales = locales }, 1, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow),
            "Seed",
            CancellationToken.None);
    }
}
