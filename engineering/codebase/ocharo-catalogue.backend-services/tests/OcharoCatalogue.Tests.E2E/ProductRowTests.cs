using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>What the price and stock sheets read of a product without opening it.</summary>
public sealed class ProductRowTests : IAsyncDisposable
{
    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Theory]
    [InlineData(0L, 110_000L)]
    [InlineData(90_000L, 90_000L)]
    [InlineData(120_000L, 0L)]
    public async Task List_ShouldGiveTheTenPiecePrice_WhateverTheSinglePieceCosts(long retail, long wholesale)
    {
        var row = await RowAsync("/api/catalogue/products", Priced(new PriceTier(1, 9, retail), new PriceTier(10, null, wholesale)));

        row.GetProperty("retailPrice").GetInt64().Should().Be(retail);
        row.GetProperty("wholesalePrice").GetInt64().Should().Be(wholesale);
    }

    [Fact]
    public async Task List_ShouldLeaveOutTheTenPiecePrice_WhenNoBandStartsThere()
    {
        var row = await RowAsync("/api/catalogue/products", Priced(new PriceTier(1, null, 90_000)));

        row.GetProperty("retailPrice").GetInt64().Should().Be(90_000);
        row.TryGetProperty("wholesalePrice", out _).Should().BeFalse();
    }

    [Theory]
    [InlineData("nameUz", "Nimcha")]
    [InlineData("nameRu", "Жилет")]
    [InlineData("nameEn", "Vest")]
    public async Task Stock_ShouldNameTheProductAsTheListDoes_WhenOneLanguageNamesIt(string field, string name)
    {
        ProductLocale Copy(string of) => of == field ? ProductFixtures.Approved(name) : ProductLocale.Empty();
        var product = ProductFixtures.Ready() with
        {
            Locales = new ProductLocales(Copy("nameUz"), Copy("nameRu"), Copy("nameEn")),
        };

        var row = await RowAsync("/api/catalogue/products/stock", product);

        row.EnumerateObject()
            .Where(value => value.Name.StartsWith("name", StringComparison.Ordinal) && value.Name != "names")
            .Select(value => $"{value.Name}: {value.Value}")
            .Should().Equal($"{field}: {name}");
    }

    private static ProductDocument Priced(params PriceTier[] tiers)
    {
        return ProductFixtures.Ready() with { Pricing = ProductFixtures.Prices() with { Tiers = tiers } };
    }

    private async Task<JsonElement> RowAsync(string path, ProductDocument product)
    {
        await using var scope = host.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ICatalogueRepository>().InsertProductAsync(
            ProductProjections.ToRecord(product, 1, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow),
            "Seed",
            CancellationToken.None);
        using var client = CatalogueSignIn.CreateClient(host.Factory, "owner");

        var answer = await client.GetFromJsonAsync<JsonElement>(path);

        return answer.GetProperty("data").EnumerateArray().Should().ContainSingle().Subject;
    }
}
