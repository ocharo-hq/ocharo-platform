using System.Reflection;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Products.Commands;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.CommandHandlers;
using OcharoCatalogue.Infrastructure.Catalogue.Products.FoundationServices;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>A bulk command saves every product it can change or none, and names each one it left.</summary>
public sealed class ProductBulkUpdateTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task Pricing_ShouldChangeNothingAndNameTheProduct_WhenOneIsSavedMeanwhile()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var ids = await SeedAsync(harness, 3);
        var input = new BulkPricingInput(ids, "percent", 10);
        var racing = RacingRepository.Over(harness.Get<ICatalogueRepository>(), () => EditAsync(harness, ids[1]));

        var raced = await new ProductPricingBulkAdjustCommandHandler(new ProductSaveService(racing, harness.Clock))
            .HandleAsync(new ProductPricingBulkAdjustCommand { Input = input }, Ct);
        var result = raced.Match(ok => ok.Data, fail => throw new CatalogueRejection(fail.Error));
        var untouched = await PricesAsync(harness, ids);
        var again = await harness.Products.AdjustPricesAsync(input, Ct);

        result.Changed.Should().Be(0);
        result.Skipped.Should().ContainSingle().Which.Should().StartWith($"{ids[1]}: saved elsewhere");
        untouched.Should().AllBeEquivalentTo(130_000);
        again.Changed.Should().Be(3);
        (await PricesAsync(harness, ids)).Should().AllBeEquivalentTo(143_000);
    }

    [Fact]
    public async Task Status_ShouldChangeNothingAndNameTheProduct_WhenOneIsSavedMeanwhile()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var ids = await SeedAsync(harness, 3);
        var input = new BulkStatusInput([.. ids, "missing"], ProductStatus.Archived);
        var racing = RacingRepository.Over(harness.Get<ICatalogueRepository>(), () => EditAsync(harness, ids[2]));

        var raced = await new ProductStatusBulkSetCommandHandler(new ProductSaveService(racing, harness.Clock))
            .HandleAsync(new ProductStatusBulkSetCommand { Input = input }, Ct);
        var result = raced.Match(ok => ok.Data, fail => throw new CatalogueRejection(fail.Error));

        result.Changed.Should().Be(0);
        result.Skipped.Select(line => line.Split(':')[0]).Should().BeEquivalentTo(["missing", ids[2]]);
        (await harness.Products.ListAsync(new ProductFilter(null, null, ProductStatus.Archived, null, null), Ct)).Should().BeEmpty();
        (await harness.Products.SetStatusAsync(input, Ct)).Changed.Should().Be(3);
    }

    [Fact]
    public async Task Pricing_ShouldRefuse_WhenTheStepIsOutOfRange()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var ids = await SeedAsync(harness, 1);

        var refused = (await FluentActions.Awaiting(() => harness.Products.AdjustPricesAsync(new BulkPricingInput(ids, "add", 1e20m), Ct))
            .Should().ThrowAsync<CatalogueRejection>()).Which;
        var tooHigh = await harness.Products.AdjustPricesAsync(new BulkPricingInput(ids, "add", 1_000_000_000), Ct);

        refused.StatusCode.Should().Be(400);
        tooHigh.Changed.Should().Be(0);
        tooHigh.Skipped.Should().ContainSingle().Which.Should().Contain("out of range");
    }

    [Fact]
    public async Task Bulk_ShouldRefuse_WhenAProductIdIsMissing()
    {
        await using var harness = await CatalogueHarness.CreateAsync();

        var pricing = (await FluentActions.Awaiting(() => harness.Products.AdjustPricesAsync(new BulkPricingInput([null!], "percent", 10), Ct))
            .Should().ThrowAsync<CatalogueRejection>()).Which;
        var status = (await FluentActions.Awaiting(() => harness.Products.SetStatusAsync(new BulkStatusInput([null!], ProductStatus.Draft), Ct))
            .Should().ThrowAsync<CatalogueRejection>()).Which;

        pricing.StatusCode.Should().Be(400);
        status.StatusCode.Should().Be(400);
    }

    private static ProductInput Priced() => new()
    {
        GarmentType = "nimcha",
        Pricing = new ProductPricing("UZS", PricingStatus.Confirmed, [new PriceTier(1, 9, 130_000), new PriceTier(10, null, 100_000)], null),
    };

    private static async Task<string[]> SeedAsync(CatalogueHarness harness, int count)
    {
        var ids = new List<string>();
        for (var index = 0; index < count; index++)
            ids.Add((await harness.Products.CreateAsync(Priced(), Ct)).Document.Id);
        return [.. ids];
    }

    private static Task EditAsync(CatalogueHarness harness, string id) =>
        harness.Products.UpdateAsync(id, Priced() with { ExpectedRevision = 1, Notes = "Saved beside" }, Ct);

    private static async Task<long?[]> PricesAsync(CatalogueHarness harness, IEnumerable<string> ids)
    {
        var prices = new List<long?>();
        foreach (var id in ids)
            prices.Add((await harness.Products.GetAsync(id, Ct)).Document.Pricing!.RetailPrice);
        return [.. prices];
    }

    /// <summary>A repository that lets another save finish between a command's reads and its first write.</summary>
    public class RacingRepository : DispatchProxy
    {
        private ICatalogueRepository inner = null!;
        private Func<Task>? beside;

        public static ICatalogueRepository Over(ICatalogueRepository inner, Func<Task> beside)
        {
            var proxy = Create<ICatalogueRepository, RacingRepository>();
            var racing = (RacingRepository)(object)proxy;
            racing.inner = inner;
            racing.beside = beside;
            return proxy;
        }

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            if (targetMethod!.Name.StartsWith("UpdateProduct", StringComparison.Ordinal) && beside is { } save)
            {
                beside = null;
                save().GetAwaiter().GetResult();
            }

            return targetMethod.Invoke(inner, args);
        }
    }
}
