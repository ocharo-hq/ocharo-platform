using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using Microsoft.AspNetCore.Mvc.Testing;
using Npgsql;
using OcharoTrends.Api;
using Testcontainers.PostgreSql;
using Xunit;

namespace OcharoTrends.Tests.E2E;

/// <summary>Saving over a stored version, the status report and the public cache lifetimes.</summary>
public sealed partial class TrendRouteTests
{
    [Fact]
    public async Task Review_ShouldReturn409WithStoredReview_WhenTwoSavesStartFromOneVersion()
    {
        await using var review = await ReviewHost.StartAsync();
        using var first = await review.EditorAsync("editor");
        using var second = await review.EditorAsync("second-editor");
        (await ListedAsync(second)).GetProperty("updatedAt").ValueKind.Should().Be(JsonValueKind.Null);

        using var saved = await first.PutAsJsonAsync(VideoUrl, Save("useful", "First note", null));
        saved.StatusCode.Should().Be(HttpStatusCode.OK);
        var stored = await saved.Content.ReadFromJsonAsync<JsonElement>();
        var version = stored.GetProperty("updatedAt").GetString();

        using var refused = await second.PutAsJsonAsync(VideoUrl, Save("skipped", "Second note", null));
        refused.StatusCode.Should().Be(HttpStatusCode.Conflict);
        refused.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        var current = (await refused.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("current");
        current.GetProperty("id").GetString().Should().Be("video-1");
        current.GetProperty("note").GetString().Should().Be("First note");
        current.GetProperty("updatedAt").GetString().Should().Be(version);
        current.GetProperty("reviewer").GetProperty("subject").GetString().Should().Be("editor");
        current.GetProperty("reviewer").GetProperty("name").GetString().Should().Be("editor");
        (await ListedAsync(first)).GetProperty("note").GetString().Should().Be("First note");

        using var retried = await second.PutAsJsonAsync(VideoUrl, Save("skipped", "Second note", version));
        retried.StatusCode.Should().Be(HttpStatusCode.OK);
        var listed = await ListedAsync(first);
        listed.GetProperty("note").GetString().Should().Be("Second note");
        listed.GetProperty("reviewer").GetProperty("subject").GetString().Should().Be("second-editor");
        listed.GetProperty("updatedAt").GetDateTimeOffset().Should().BeAfter(stored.GetProperty("updatedAt").GetDateTimeOffset());

        using var stale = await first.PutAsJsonAsync(VideoUrl, Save("useful", "First again", version));
        stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Review_ShouldKeepOneOfManyConcurrentSaves_WhenTheyShareAVersion()
    {
        await using var review = await ReviewHost.StartAsync();
        using var editor = await review.EditorAsync("editor");
        string? version = null;
        for (var round = 0; round < 2; round++)
        {
            var answers = await Task.WhenAll(Enumerable.Range(0, 8)
                .Select(index => editor.PutAsJsonAsync(VideoUrl, Save("useful", $"Round {round} save {index}", version))));

            answers.Count(answer => answer.StatusCode == HttpStatusCode.OK).Should().Be(1);
            answers.Count(answer => answer.StatusCode == HttpStatusCode.Conflict).Should().Be(7);
            version = (await ListedAsync(editor)).GetProperty("updatedAt").GetString();
        }
    }

    [Fact]
    public async Task Review_ShouldAcceptTheSameInstant_WhenItIsWrittenWithAnotherOffset()
    {
        await using var review = await ReviewHost.StartAsync();
        using var editor = await review.EditorAsync("editor");
        (await editor.PutAsJsonAsync(VideoUrl, Save("useful", "First", null))).EnsureSuccessStatusCode();
        var version = (await ListedAsync(editor)).GetProperty("updatedAt").GetDateTimeOffset();
        (version.Ticks % TimeSpan.TicksPerMillisecond).Should().Be(0);

        using var saved = await editor.PutAsJsonAsync(VideoUrl,
            Save("useful", "Second", version.ToOffset(TimeSpan.FromHours(5)).ToString("O")));

        saved.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Review_ShouldReturn400_WhenUpdatedAtIsMissing()
    {
        await using var review = await ReviewHost.StartAsync();
        using var editor = await review.EditorAsync("editor");

        using var refused = await editor.PutAsJsonAsync(VideoUrl, new { status = "useful", note = "No version" });

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ListedAsync(editor)).GetProperty("status").GetString().Should().Be("unreviewed");
    }

    [Fact]
    public async Task Migrations_ShouldBeStampedWithTheBuild_WhenReviewStorageIsApplied()
    {
        await using var review = await ReviewHost.StartAsync();
        using var client = Client(review.Host);
        await using var source = NpgsqlDataSource.Create(review.ConnectionString);
        await using var command = source.CreateCommand(
            "SELECT count(*), count(*) FILTER (WHERE version = $1) FROM trends.trends_migration_history");
        command.Parameters.AddWithValue(BuildIdentity.MigrationVersion);
        await using var reader = await command.ExecuteReaderAsync();
        await reader.ReadAsync();

        reader.GetInt64(0).Should().Be(2);
        reader.GetInt64(1).Should().Be(2);
    }

    [Fact]
    public async Task Status_ShouldReportTheBuild_WhenNoSessionExists()
    {
        using var directory = new Fixtures();
        await using var preview = CreateHost(directory.SeedSettings);
        await AssertStatusAsync(preview);

        await using var review = await ReviewHost.StartAsync();
        await AssertStatusAsync(review.Host);
    }

    [Fact]
    public async Task PublicRoutes_ShouldStateTheirCacheLifetime_WhenTheyAnswer()
    {
        using var directory = new Fixtures();
        var frames = Path.Combine(directory.Root, "storyboards", "shoe-sweep");
        Directory.CreateDirectory(frames);
        File.WriteAllBytes(Path.Combine(frames, "01-low-left.png"), [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        var release = Path.Combine(directory.Root, "storyboard-release.json");
        File.WriteAllText(release, StoryboardRelease);
        await using var host = CreateHost(new Dictionary<string, string?>(directory.SeedSettings)
        {
            ["Trends:PublishedGuidePath"] = release,
            ["Trends:StoryboardPath"] = Path.Combine(directory.Root, "storyboards"),
        });
        using var client = Client(host);

        using var guides = await client.GetAsync(PublicUrl);
        using var image = await client.GetAsync("/api/trends/public/storyboards/shoe-sweep/01-low-left.png");
        using var missing = await client.GetAsync("/api/trends/public/storyboards/shoe-sweep/none.png");

        guides.Headers.CacheControl!.Public.Should().BeTrue();
        guides.Headers.CacheControl.MaxAge.Should().Be(TimeSpan.FromMinutes(5));
        image.Headers.CacheControl!.Public.Should().BeTrue();
        image.Headers.CacheControl.MaxAge.Should().Be(TimeSpan.FromDays(1));
        missing.StatusCode.Should().Be(HttpStatusCode.NotFound);
        missing.Headers.CacheControl?.MaxAge.Should().BeNull();
    }

    private static object Save(string status, string note, string? updatedAt) => new { status, note, updatedAt };

    private static async Task<JsonElement> ListedAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<JsonElement>(ReviewUrl)).EnumerateArray().Single();

    private static async Task AssertStatusAsync(WebApplicationFactory<Program> host)
    {
        using var client = Client(host);
        using var status = await client.GetAsync("/api/system/status");

        status.StatusCode.Should().Be(HttpStatusCode.OK);
        status.Headers.CacheControl!.NoStore.Should().BeTrue();
        var body = await status.Content.ReadFromJsonAsync<JsonElement>();
        body.GetProperty("service").GetString().Should().Be("OcharoTrends");
        body.GetProperty("status").GetString().Should().Be("live");
        body.GetProperty("version").GetString().Should().Be(BuildIdentity.Version);
    }

    /// <summary>A review-enabled host over its own PostgreSQL.</summary>
    private sealed class ReviewHost : IAsyncDisposable
    {
        private readonly PostgreSqlContainer database;
        private readonly Fixtures directory;
        private readonly BootSettings boot;

        private ReviewHost(PostgreSqlContainer database)
        {
            this.database = database;
            directory = new Fixtures();
            var settings = new Dictionary<string, string?>(directory.SeedSettings)
            {
                ["ConnectionStrings:Database"] = database.GetConnectionString(),
                ["Identity:Client:Authority"] = "https://identity.example.test/",
                ["Identity:Client:ClientId"] = "ocharo-trends",
                ["Identity:Client:ClientSecret"] = "test-secret",
                ["Trends:OrganizationId"] = Organization.ToString("D"),
                ["Migrations:OwnerInstance"] = "ocharo-trends@test",
                ["LOCAL_SETTINGS"] = "true",
            };
            boot = new BootSettings(settings);
            Host = CreateHost(settings, testIdentity: true);
        }

        internal WebApplicationFactory<Program> Host { get; }
        internal string ConnectionString => database.GetConnectionString();

        internal static async Task<ReviewHost> StartAsync()
        {
            var database = new PostgreSqlBuilder().WithImage("postgres:18-alpine").Build();
            await database.StartAsync();
            return new ReviewHost(database);
        }

        internal async Task<HttpClient> EditorAsync(string role)
        {
            var client = Client(Host, role);
            await AddCsrfAsync(client);
            return client;
        }

        public async ValueTask DisposeAsync()
        {
            await Host.DisposeAsync();
            boot.Dispose();
            directory.Dispose();
            await database.DisposeAsync();
        }
    }
}
