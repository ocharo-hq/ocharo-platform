using OcharoCatalogue.Application.Catalogue.Collections.Models;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>The bounds a collection save refuses.</summary>
public sealed class CollectionInputTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private static readonly CollectionInput Valid = new(null, "wave-1", new CollectionNames("To'lqin 1", null, null), null, [], false, 0);

    [Fact]
    public async Task Save_ShouldRefuseNamingTheField_WhenTextOrACountIsOverItsBound()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var name = new string('n', 121);
        (CollectionInput Input, string Names)[] cases =
        [
            (Valid with { Id = new string('i', 65) }, "Collection id"),
            (Valid with { Names = new CollectionNames(name, null, null) }, "at most 120"),
            (Valid with { Names = new CollectionNames("Wave", name, null) }, "at most 120"),
            (Valid with { Names = new CollectionNames("Wave", null, name) }, "at most 120"),
            (Valid with { Description = new string('d', 4001) }, "description"),
            (Valid with { SortOrder = 100_001 }, "Sort order"),
            (Valid with { SortOrder = int.MinValue }, "Sort order"),
            (Valid with { ProductIds = Enumerable.Range(1, 1001).Select(number => $"nimcha-v{number}").ToList() }, "at most 1000 products"),
            (Valid with { ProductIds = [null!] }, "productIds"),
            (Valid with { Id = null, Names = new CollectionNames(null!, null, null) }, "Uzbek name"),
        ];

        foreach (var (input, names) in cases)
        {
            var refused = (await FluentActions.Awaiting(() => harness.Collections.SaveAsync(null, input, Ct))
                .Should().ThrowAsync<CatalogueRejection>(names)).Which;

            refused.StatusCode.Should().Be(400, names);
            refused.Message.Should().Contain(names);
        }

        (await harness.Collections.ListAsync(Ct)).Should().BeEmpty();
    }

    [Fact]
    public async Task Save_ShouldAcceptTheCollection_WhenEachFieldIsAtItsBound()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var name = new string('n', 120);
        var input = Valid with
        {
            Id = new string('i', 64),
            Names = new CollectionNames(name, name, name),
            Description = new string('d', 4000),
            SortOrder = -100_000,
        };

        var saved = await harness.Collections.SaveAsync(null, input, Ct);

        saved.Revision.Should().Be(1);
        saved.Document.Id.Should().HaveLength(64);
    }
}
