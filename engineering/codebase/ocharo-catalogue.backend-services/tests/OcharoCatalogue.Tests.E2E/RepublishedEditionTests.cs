using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Persistence;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>An edition published again names who put it back, and keeps who made it public first.</summary>
public sealed class RepublishedEditionTests : IAsyncLifetime
{
    // PostgreSQL keeps microseconds, the host's clock counts finer.
    private static readonly TimeSpan Stored = TimeSpan.FromMicroseconds(1);

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private HttpClient owner = null!;
    private string design = null!;

    public async Task InitializeAsync()
    {
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        design = $"/api/catalogue/designs/{(await seeder.SaveDesignAsync()).Id}";
        owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
    }

    public async Task DisposeAsync()
    {
        owner.Dispose();
        await host.DisposeAsync();
    }

    [Fact]
    public async Task Edition_ShouldKeepBothPublications_WhenItIsPutBackAfterAnother()
    {
        var first = (await owner.PrepareReleaseAsync(design)).Text("id")!;
        var second = (await owner.PrepareReleaseAsync(design)).Text("id")!;
        var published = await PublishAsync(first);
        var replaced = await PublishAsync(second);
        await ForgetPublisherAsync(first);
        var again = await PublishAsync(first);

        var releases = (await owner.DataAsync($"{design}/releases")).EnumerateArray().ToDictionary(release => release.Text("id")!);
        using var visitor = CatalogueSignIn.CreateClient(host.Factory, null);
        var edition = await visitor.DataAsync("/api/public/catalogue/editions/spring?locale=en");

        published.Text("firstPublishedAtUtc").Should().BeNull("one publication is the first and the last");
        At(releases[first], "publishedAtUtc").Should().BeCloseTo(At(again, "publishedAtUtc"), Stored);
        releases[first].GetProperty("isCurrent").GetBoolean().Should().BeTrue();
        At(releases[first], "publishedAtUtc").Should().BeAfter(At(replaced, "publishedAtUtc"));
        releases[first].GetProperty("publishedBy").Text("subject").Should().Be(CatalogueSignIn.Owner);
        At(releases[first], "firstPublishedAtUtc").Should().BeCloseTo(At(published, "publishedAtUtc"), Stored);
        releases[first].Text("firstPublishedBy").Should().BeNull("the build that published it first named nobody");
        releases[second].Text("firstPublishedAtUtc").Should().BeNull();
        At(edition, "publishedAtUtc").Should().BeCloseTo(At(published, "publishedAtUtc"), Stored, "readers see when it came out");
    }

    [Fact]
    public async Task Edition_ShouldKeepItsFirstPublication_HoweverOftenItIsPutBack()
    {
        var id = (await owner.PrepareReleaseAsync(design)).Text("id")!;
        var published = await PublishAsync(id);
        await PublishAsync(id);
        var last = await PublishAsync(id);

        At(last, "firstPublishedAtUtc").Should().BeCloseTo(At(published, "publishedAtUtc"), Stored);
        last.GetProperty("firstPublishedBy").Text("subject").Should().Be(CatalogueSignIn.Owner);
    }

    private static DateTimeOffset At(JsonElement item, string member)
    {
        return item.GetProperty(member).GetDateTimeOffset();
    }

    private Task<JsonElement> PublishAsync(string id)
    {
        return owner.DataAsync(HttpMethod.Post, $"{design}/releases/{id}/publish", new { expectedRevision = 1 });
    }

    // As the build before authorship leaves a release it publishes.
    private async Task ForgetPublisherAsync(string id)
    {
        await using var scope = host.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<OcharoCatalogueDbContext>().CatalogueReleases
            .Where(release => release.Id == Guid.Parse(id))
            .ExecuteUpdateAsync(set => set
                .SetProperty(release => release.PublishedBySubject, (string?)null)
                .SetProperty(release => release.PublishedByName, (string?)null));
    }
}
