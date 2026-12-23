using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Domain.Catalogue.Entities;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>What the gallery makes of a stored design today's rules would refuse.</summary>
public sealed class StoredDesignTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task Gallery_ShouldShowEveryDesign_WhenOneHoldsANumberPostgresCannotRead()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var seeder = new ReleaseSeeder(harness.Services);
        await seeder.SeedProductAsync(81);
        await seeder.SaveDesignAsync("autumn");
        var stored = ReleaseSeeder.Snapshot().GetRawText().Replace("\"width\":210", "\"width\":210,\"bleed\":1e-20000", StringComparison.Ordinal);
        await harness.Get<IDesignRepository>().SaveAsync(
            new CatalogueDesignRecord
            {
                Id = Guid.CreateVersion7(), Title = "Spring", Slug = "spring", Locale = "en", Json = stored,
                CreatedAtUtc = harness.Clock.GetUtcNow(), UpdatedAtUtc = harness.Clock.GetUtcNow(),
            },
            null,
            Ct);

        var cards = await harness.Designs.ListAsync(false, Ct);

        stored.Should().Contain("1e-20000");
        cards.Should().HaveCount(2);
        cards.Single(card => card.Title == "Spring" && card.Catalogue.Slug == "spring").Catalogue
            .Should().Be(cards.Single(card => card.Catalogue.Slug == "autumn").Catalogue with { Slug = "spring" });
    }
}
