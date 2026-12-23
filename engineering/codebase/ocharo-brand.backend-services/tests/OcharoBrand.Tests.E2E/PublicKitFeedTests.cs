using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace OcharoBrand.Tests.E2E;

/// <summary>What the anonymous feed shows, records and lets browsers do (B2, B5, B6, B8, B13, B14).</summary>
public sealed class PublicKitFeedTests : IAsyncLifetime
{
    private readonly SeededBrand brand = new();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await brand.DisposeAsync();

    [Fact]
    public async Task Media_ShouldStayPublic_WhenAStartedAppearanceIsCancelled()
    {
        using var owner = await brand.OwnerAsync();
        using var app = brand.Anonymous();
        var path = $"/api/public/brand/media/{TestArtwork.Sha(TestArtwork.Png(240))}";
        var id = await ScheduleAsync(owner, "on-light", 240);

        using var during = await app.GetAsync(path);
        (await owner.PostAsJsonAsync($"/api/brand/appearances/{id}/cancel", new { expectedRevision = 1 })).StatusCode.Should().Be(HttpStatusCode.OK);
        using var after = await app.GetAsync(path);

        during.StatusCode.Should().Be(HttpStatusCode.OK);
        after.StatusCode.Should().Be(HttpStatusCode.OK);
        TestArtwork.Sha(await app.GetByteArrayAsync("/api/public/brand/logo/on-light")).Should().Be(TestArtwork.Sha(TestArtwork.Png(60)));
    }

    [Fact]
    public async Task Media_ShouldStayPrivate_WhenItsAppearanceIsCancelledBeforeItStarts()
    {
        using var owner = await brand.OwnerAsync();
        using var app = brand.Anonymous();
        var path = $"/api/public/brand/media/{TestArtwork.Sha(TestArtwork.Png(240))}";
        var id = await ScheduleAsync(owner, "on-light", 240, startsInHours: 24);

        await app.GetAsync("/api/public/brand");
        using var before = await app.GetAsync(path);
        await owner.PostAsJsonAsync($"/api/brand/appearances/{id}/cancel", new { expectedRevision = 1 });
        brand.Time.Advance(TimeSpan.FromHours(30));
        using var after = await app.GetAsync(path);

        before.StatusCode.Should().Be(HttpStatusCode.NotFound);
        after.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Logo_ShouldFollowTheEvent_WhenItsSlotBorrowsTheOverriddenOne()
    {
        using var owner = await brand.OwnerAsync();
        using var app = brand.Anonymous();
        await ScheduleAsync(owner, "master", 230);
        var artwork = TestArtwork.Sha(TestArtwork.Png(230));

        var social = await app.GetByteArrayAsync("/api/public/brand/logo/social");
        var light = await app.GetByteArrayAsync("/api/public/brand/logo/on-light");
        var kit = await app.GetFromJsonAsync<JsonElement>("/api/public/brand");

        TestArtwork.Sha(social).Should().Be(artwork);
        kit.GetProperty("logos").GetProperty("social").GetProperty("fromAppearance").GetBoolean().Should().BeTrue();
        // The light-surface slot has its own released file, so the master's event does not touch it.
        TestArtwork.Sha(light).Should().Be(TestArtwork.Sha(TestArtwork.Png(60)));
    }

    [Fact]
    public async Task Consumers_ShouldStayEmpty_WhenAHundredUnknownNamesRead()
    {
        using var owner = await brand.OwnerAsync();
        using var app = brand.Anonymous();

        for (var index = 0; index < 100; index++)
            (await app.GetAsync($"/api/public/brand?app=random-{index}")).StatusCode.Should().Be(HttpStatusCode.OK);
        var unknown = (await SeededBrand.GetAsync(owner, "/api/brand/consumers")).GetArrayLength();
        await app.GetAsync("/api/public/brand?app=Blog");

        unknown.Should().Be(0);
        (await SeededBrand.GetAsync(owner, "/api/brand/consumers")).EnumerateArray().Single().GetProperty("app").GetString().Should().Be("blog");
    }

    [Fact]
    public async Task Consumers_ShouldBeWrittenOnceAMinute_WhenOneAppReadsOften()
    {
        using var owner = await brand.OwnerAsync();
        using var app = brand.Anonymous();

        await app.GetAsync("/api/public/brand?app=blog");
        var first = await SeenAsync(owner);
        brand.Time.Advance(TimeSpan.FromSeconds(20));
        await app.GetAsync("/api/public/brand?app=blog");
        var again = await SeenAsync(owner);
        brand.Time.Advance(TimeSpan.FromSeconds(50));
        await app.GetAsync("/api/public/brand?app=blog");
        var later = await SeenAsync(owner);

        again.Should().Be(first);
        later.Should().Be(first.AddSeconds(70));

        static async Task<DateTimeOffset> SeenAsync(HttpClient owner) =>
            (await SeededBrand.GetAsync(owner, "/api/brand/consumers"))[0].GetProperty("lastSeenAt").GetDateTimeOffset();
    }

    [Theory]
    [InlineData("Cormorant Garamond, Georgia")]
    [InlineData("x;}*{display:none}")]
    [InlineData("Inter\"; } body { display: none")]
    public async Task IdentitySave_ShouldAnswer400_WhenAFontIsNotOneFamilyName(string font)
    {
        using var owner = await brand.OwnerAsync();
        var identity = await IdentityAsync(owner);
        identity["typography"] = new { display = font, body = "Arial" };

        using var saved = await owner.PutAsJsonAsync("/api/brand/identity", new { expectedRevision = 1, identity });

        saved.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Tokens_ShouldQuoteOneFamilyAndKeepFreeTextOut_WhenAnOldReleaseHoldsHostileValues()
    {
        using var app = brand.Anonymous();
        await brand.ExecuteAsync("""
            UPDATE brand.releases SET json = replace(replace(replace(json,
                '"Ocharo"', '"Evil */ body{display:none} /*"'), '"display":"Georgia"', '"display":"Cormorant Garamond, Georgia"'),
                '"body":"Arial"', '"body":"x;}*{display:none}"')
            """);

        var tokens = await app.GetStringAsync("/api/public/brand/tokens.css");

        tokens.Should().Contain("--ocharo-font-display: \"Cormorant Garamond\", Georgia, serif;");
        tokens.Should().Contain("--ocharo-font-body: Arial, sans-serif;");
        tokens.Should().NotContain("display:none").And.NotContain("Evil");
    }

    [Fact]
    public async Task Tokens_ShouldQuoteTheFamily_WhenItHasNoSpace()
    {
        using var app = brand.Anonymous();

        var tokens = await app.GetStringAsync("/api/public/brand/tokens.css");

        tokens.Should().Contain("--ocharo-font-display: \"Georgia\", Georgia, serif;");
        tokens.Should().Contain("--ocharo-font-body: \"Arial\", Arial, sans-serif;");
    }

    [Fact]
    public async Task Preflight_ShouldAllowTheAppHeader_WhenAnotherOriginAsks()
    {
        using var app = brand.Anonymous();
        using var ask = new HttpRequestMessage(HttpMethod.Options, "/api/public/brand");
        ask.Headers.Add("Origin", "https://catalogue.example.test");
        ask.Headers.Add("Access-Control-Request-Method", "GET");
        ask.Headers.Add("Access-Control-Request-Headers", "x-ocharo-app");

        using var answer = await app.SendAsync(ask);
        using var privateAsk = new HttpRequestMessage(HttpMethod.Options, "/api/brand/draft");
        using var privateAnswer = await app.SendAsync(privateAsk);

        answer.StatusCode.Should().Be(HttpStatusCode.NoContent);
        answer.Headers.GetValues("Access-Control-Allow-Origin").Single().Should().Be("*");
        answer.Headers.GetValues("Access-Control-Allow-Headers").Single().Should().Be("X-Ocharo-App");
        answer.Headers.GetValues("Access-Control-Allow-Methods").Single().Should().Be("GET, HEAD");
        privateAnswer.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Logo_ShouldAnswer304_WhenTheClientAlreadyHoldsTheFile()
    {
        using var app = brand.Anonymous();
        using var first = await app.GetAsync("/api/public/brand/logo/master");
        using var again = new HttpRequestMessage(HttpMethod.Get, "/api/public/brand/logo/master");
        again.Headers.IfNoneMatch.Add(first.Headers.ETag!);
        using var other = new HttpRequestMessage(HttpMethod.Get, "/api/public/brand/logo/master");
        other.Headers.IfNoneMatch.Add(new EntityTagHeaderValue("\"another-file\""));

        using var unchanged = await app.SendAsync(again);
        using var changed = await app.SendAsync(other);

        first.Headers.ETag!.Tag.Should().Be($"\"{TestArtwork.Sha(TestArtwork.Png(10))}\"");
        unchanged.StatusCode.Should().Be(HttpStatusCode.NotModified);
        (await unchanged.Content.ReadAsByteArrayAsync()).Should().BeEmpty();
        changed.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task PinnedRelease_ShouldBeCachedAnHour_WhenItsFileIdsMayStillChange()
    {
        using var app = brand.Anonymous();

        using var pinned = await app.GetAsync("/api/public/brand/releases/1");

        pinned.Headers.CacheControl!.MaxAge.Should().Be(TimeSpan.FromHours(1));
        pinned.Headers.CacheControl.ToString().Should().NotContain("immutable");
    }

    private async Task<string> ScheduleAsync(HttpClient owner, string slot, byte shade, int startsInHours = -1)
    {
        var version = await SeededBrand.UploadLogoAsync(owner, slot, shade);
        var startsAt = brand.Time.GetUtcNow().AddHours(startsInHours);
        var saved = await SeededBrand.DataAsync(await owner.PostAsJsonAsync("/api/brand/appearances", new
        {
            name = "Event", startsAt, endsAt = startsAt.AddDays(2), overrides = new Dictionary<string, string> { [slot] = version },
        }));
        return saved.GetProperty("id").GetString()!;
    }

    private static async Task<Dictionary<string, object?>> IdentityAsync(HttpClient owner) =>
        JsonSerializer.Deserialize<Dictionary<string, object?>>(
            (await SeededBrand.GetAsync(owner, "/api/brand/draft")).GetProperty("draft").GetProperty("identity").GetRawText())!;
}
