using System.Net.Http.Json;
using System.Text.Json;

namespace OcharoBrand.Tests.E2E;

/// <summary>Actors are kept and answered, the lists are paged (O5) and release 1 reads in English (B16).</summary>
public sealed class BrandHistoryTests : IAsyncLifetime
{
    private readonly SeededBrand brand = new();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await brand.DisposeAsync();

    [Fact]
    public async Task Releases_ShouldNameTheFirstOneInEnglish_WhenNothingCameBefore()
    {
        using var owner = await brand.OwnerAsync();

        var first = (await SeededBrand.GetAsync(owner, "/api/brand/releases"))[0];

        first.GetProperty("changes").EnumerateArray().Select(change => change.GetString()).Should().Equal("First release");
        first.TryGetProperty("publishedBy", out _).Should().BeFalse("the seed is no person");
    }

    [Fact]
    public async Task History_ShouldNameEachPerson_WhenTheyChangeApproveScheduleAndPublish()
    {
        using var owner = await brand.OwnerAsync();
        using var editor = await brand.EditorAsync();
        var version = await SeededBrand.UploadLogoAsync(editor, "on-light", 90);

        var draft = await SeededBrand.DataAsync(await editor.PostAsJsonAsync("/api/brand/logos/on-light/current", new { expectedRevision = 1, versionId = version }));
        var approved = await SeededBrand.DataAsync(await owner.PostAsJsonAsync($"/api/brand/logos/versions/{version}/status", new { status = "approved" }));
        var release = await SeededBrand.DataAsync(await owner.PostAsJsonAsync("/api/brand/publish", new { expectedRevision = 2, note = "New light logo" }));
        var startsAt = brand.Time.GetUtcNow().AddDays(1);
        var appearance = await SeededBrand.DataAsync(await owner.PostAsJsonAsync("/api/brand/appearances",
            new { name = "Event", startsAt, endsAt = startsAt.AddDays(1), accentHex = "#112233" }));

        Person(draft, "updatedBy").Should().Be(("editor-sub", "Aziz Editor"));
        Person(approved, "approvedBy").Should().Be(("owner-sub", "Malika Owner"));
        approved.GetProperty("approvedAt").GetDateTimeOffset().Should().Be(brand.Time.GetUtcNow());
        Person(release, "publishedBy").Should().Be(("owner-sub", "Malika Owner"));
        Person(appearance, "scheduledBy").Should().Be(("owner-sub", "Malika Owner"));
        Person(appearance, "updatedBy").Should().Be(("owner-sub", "Malika Owner"));
        Person((await SeededBrand.GetAsync(owner, "/api/brand/history"))[0], "savedBy").Should().Be(("editor-sub", "Aziz Editor"));
        Person((await SeededBrand.GetAsync(owner, "/api/brand/releases"))[0], "publishedBy").Should().Be(("owner-sub", "Malika Owner"));
        (await brand.ScalarAsync<string>("SELECT string_agg(coalesce(json, ''), '') FROM brand.releases")).Should().NotContain("owner-sub");
    }

    [Fact]
    public async Task Approval_ShouldBeCleared_WhenTheLogoReturnsToDraft()
    {
        using var owner = await brand.OwnerAsync();
        var version = await SeededBrand.UploadLogoAsync(owner, "on-light", 91);

        await owner.PostAsJsonAsync($"/api/brand/logos/versions/{version}/status", new { status = "approved" });
        var returned = await SeededBrand.DataAsync(await owner.PostAsJsonAsync($"/api/brand/logos/versions/{version}/status", new { status = "draft" }));

        returned.GetProperty("status").GetString().Should().Be("draft");
        returned.TryGetProperty("approvedBy", out _).Should().BeFalse();
        returned.TryGetProperty("approvedAt", out _).Should().BeFalse();
    }

    [Theory]
    [InlineData("history", "revision")]
    [InlineData("releases", "version")]
    public async Task Lists_ShouldAnswerFiftyRowsFromTheCursor_WhenMoreAreStored(string route, string key)
    {
        using var owner = await brand.OwnerAsync();
        await brand.ExecuteAsync("""
            INSERT INTO brand.draft_revisions (id, revision, saved_at, summary, json)
            SELECT gen_random_uuid(), n, now(), 'Identity edited', '{}' FROM generate_series(2, 60) n;
            INSERT INTO brand.releases (version, published_at, json) SELECT n, now(), json FROM brand.releases, generate_series(2, 60) n WHERE version = 1;
            """);

        var newest = await SeededBrand.GetAsync(owner, $"/api/brand/{route}");
        var older = await SeededBrand.GetAsync(owner, $"/api/brand/{route}?before=11");

        newest.EnumerateArray().Select(row => row.GetProperty(key).GetInt32()).Should().Equal(Enumerable.Range(11, 50).Reverse());
        older.EnumerateArray().Select(row => row.GetProperty(key).GetInt32()).Should().Equal(Enumerable.Range(1, 10).Reverse());
    }

    private static (string?, string?) Person(JsonElement owner, string property)
    {
        var person = owner.GetProperty(property);
        return (person.GetProperty("subject").GetString(), person.GetProperty("name").GetString());
    }
}
