using System.Net;
using System.Net.Http.Json;

namespace OcharoBrand.Tests.E2E;

/// <summary>B3, B4: an appearance changes only from its opened revision, stays cancelled and shares no day.</summary>
public sealed class AppearanceRevisionTests : IAsyncLifetime
{
    private readonly SeededBrand brand = new();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await brand.DisposeAsync();

    [Fact]
    public async Task Save_ShouldAnswer404_WhenTheIdIsUnknown()
    {
        using var owner = await brand.OwnerAsync();

        using var saved = await owner.PostAsJsonAsync("/api/brand/appearances", Body("missing-id", 1));

        saved.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await SeededBrand.GetAsync(owner, "/api/brand/appearances")).GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Save_ShouldAnswer409AndStayCancelled_WhenAnotherTabCancelledIt()
    {
        using var owner = await brand.OwnerAsync();
        var id = await CreateAsync(owner);
        using var cancelled = await owner.PostAsJsonAsync($"/api/brand/appearances/{id}/cancel", new { expectedRevision = 1 });

        using var saved = await owner.PostAsJsonAsync("/api/brand/appearances", Body(id, 1));
        using var savedAtItsRevision = await owner.PostAsJsonAsync("/api/brand/appearances", Body(id, 2));
        using var cancelledAgain = await owner.PostAsJsonAsync($"/api/brand/appearances/{id}/cancel", new { expectedRevision = 2 });

        cancelled.StatusCode.Should().Be(HttpStatusCode.OK);
        saved.StatusCode.Should().Be(HttpStatusCode.Conflict);
        savedAtItsRevision.StatusCode.Should().Be(HttpStatusCode.Conflict);
        cancelledAgain.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await SeededBrand.GetAsync(owner, "/api/brand/appearances"))[0].GetProperty("status").GetString().Should().Be("cancelled");
    }

    [Fact]
    public async Task SaveAndCancel_ShouldAnswer409_WhenTheRevisionIsStale()
    {
        using var owner = await brand.OwnerAsync();
        var id = await CreateAsync(owner);

        var edited = await SeededBrand.DataAsync(await owner.PostAsJsonAsync("/api/brand/appearances", Body(id, 1, "Second name")));
        using var staleSave = await owner.PostAsJsonAsync("/api/brand/appearances", Body(id, 1, "Third name"));
        using var staleCancel = await owner.PostAsJsonAsync($"/api/brand/appearances/{id}/cancel", new { expectedRevision = 1 });

        edited.GetProperty("revision").GetInt32().Should().Be(2);
        staleSave.StatusCode.Should().Be(HttpStatusCode.Conflict);
        staleCancel.StatusCode.Should().Be(HttpStatusCode.Conflict);
        var stored = (await SeededBrand.GetAsync(owner, "/api/brand/appearances"))[0];
        stored.GetProperty("name").GetString().Should().Be("Second name");
        stored.GetProperty("status").GetString().Should().Be("scheduled");
    }

    [Fact]
    public async Task SaveAndCancel_ShouldAnswer400_WhenTheRevisionIsMissing()
    {
        using var owner = await brand.OwnerAsync();
        var id = await CreateAsync(owner);

        using var saved = await owner.PostAsJsonAsync("/api/brand/appearances", Body(id, null));
        using var cancelled = await owner.PostAsJsonAsync($"/api/brand/appearances/{id}/cancel", new { });

        saved.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        cancelled.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Save_ShouldLetOneWin_WhenOverlappingSavesArriveAtOnce()
    {
        using var owner = await brand.OwnerAsync();

        var answers = await Task.WhenAll(Enumerable.Range(0, 8).Select(index => Task.Run(() =>
            owner.PostAsJsonAsync("/api/brand/appearances", Body(null, null, $"Campaign {index}")))));

        answers.Count(answer => answer.StatusCode == HttpStatusCode.OK).Should().Be(1);
        answers.Count(answer => answer.StatusCode == HttpStatusCode.Conflict).Should().Be(7);
        (await SeededBrand.GetAsync(owner, "/api/brand/appearances")).GetArrayLength().Should().Be(1);
    }

    private object Body(string? id, int? expectedRevision, string name = "Navro‘z")
    {
        var now = brand.Time.GetUtcNow();
        return new { id, expectedRevision, name, startsAt = now.AddDays(1), endsAt = now.AddDays(3), accentHex = "#1f7a4d" };
    }

    private async Task<string> CreateAsync(HttpClient owner) =>
        (await SeededBrand.DataAsync(await owner.PostAsJsonAsync("/api/brand/appearances", Body(null, null)))).GetProperty("id").GetString()!;
}
