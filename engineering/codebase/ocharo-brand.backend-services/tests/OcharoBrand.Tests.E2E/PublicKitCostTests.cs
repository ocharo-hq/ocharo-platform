using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Persistence;
using WoD.Sdk.Beta.Be.Files.References;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Files.Uploads;
using WoD.Sdk.Beta.Be.Files.Urls;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Tests.E2E;

/// <summary>The feed's cost (O1-O4), a 429 on a flood, and a failed consumer record that fails no read (B5).</summary>
public sealed class PublicKitCostTests
{
    [Fact]
    public async Task PublicRoutes_ShouldAskTheStoreNothing_WhenTheKitWasJustRead()
    {
        var queries = new QueryCounter();
        await using var brand = new SeededBrand(services: services =>
            services.ConfigureDbContext<OcharoBrandDbContext>(options => options.AddInterceptors(queries)));
        using var app = brand.Anonymous();
        await app.GetAsync("/api/public/brand");
        var warm = queries.Count;

        await app.GetAsync("/api/public/brand?locale=ru");
        await app.GetAsync("/api/public/brand/tokens.css");
        var kitAndTokens = queries.Count - warm;
        await app.GetAsync($"/api/public/brand/media/{TestArtwork.Sha(TestArtwork.Png(10))}");
        var media = queries.Count - warm;

        warm.Should().BeGreaterThan(0);
        kitAndTokens.Should().Be(0);
        media.Should().Be(1, "local bytes still need the image's row; the disclosure check needs none");
    }

    [Fact]
    public async Task Kit_ShouldShowAPublishAtOnceAndAnotherReplicasWithinHalfAMinute()
    {
        await using var brand = new SeededBrand();
        using var owner = await brand.OwnerAsync();
        using var app = brand.Anonymous();
        await app.GetAsync("/api/public/brand");
        var version = await SeededBrand.UploadLogoAsync(owner, "on-light", 92);
        await owner.PostAsJsonAsync("/api/brand/logos/on-light/current", new { expectedRevision = 1, versionId = version });

        await owner.PostAsJsonAsync("/api/brand/publish", new { expectedRevision = 2, note = "Second" });
        var own = await ReleaseAsync(app);
        // Another replica's publish: a row this host's own cache does not hear about.
        await brand.ExecuteAsync("INSERT INTO brand.releases (version, published_at, json) SELECT 3, now(), replace(json, '\"version\":2', '\"version\":3') FROM brand.releases WHERE version = 2");
        var kept = await ReleaseAsync(app);
        brand.Time.Advance(TimeSpan.FromSeconds(31));
        var later = await ReleaseAsync(app);

        (own, kept, later).Should().Be((2, 2, 3));
    }

    [Fact]
    public async Task FilesLinks_ShouldBeIssuedOncePerFiveMinutes_WhenALogoIsReadOften()
    {
        var files = new TestFiles();
        var links = new CountingLinks(files);
        await using var brand = new SeededBrand(new() { ["Files:BaseUrl"] = TestFiles.BaseUrl }, services =>
        {
            services.AddSingleton<IFileUploadsBroker>(files);
            services.AddSingleton<IFileStoreBroker>(files);
            services.AddSingleton<IFileReferencesBroker>(files);
            services.AddSingleton<IFileUrlsBroker>(links);
        });
        using var app = brand.Anonymous();

        for (var read = 0; read < 5; read++)
            (await app.GetAsync("/api/public/brand/logo/master")).StatusCode.Should().Be(HttpStatusCode.Redirect);
        var first = links.Issued;
        brand.Time.Advance(TimeSpan.FromMinutes(6));
        await app.GetAsync("/api/public/brand/logo/master");

        first.Should().Be(1);
        links.Issued.Should().Be(2);
    }

    [Fact]
    public async Task Kit_ShouldAnswer200AndWarnOnce_WhenTheConsumerCannotBeRecorded()
    {
        var consumers = new FailingConsumers();
        await using var brand = new SeededBrand(services: services => services.AddSingleton<IConsumerRepository>(consumers));
        using var app = brand.Anonymous();

        using var first = await app.GetAsync("/api/public/brand?app=catalogue");
        using var second = await app.GetAsync("/api/public/brand?app=catalogue");

        first.StatusCode.Should().Be(HttpStatusCode.OK);
        second.StatusCode.Should().Be(HttpStatusCode.OK);
        consumers.Attempts.Should().Be(1);
    }

    [Fact]
    public async Task Kit_ShouldAnswer429_WhenOneAddressPassesTheConfiguredLimit()
    {
        await using var brand = new SeededBrand(new() { ["RateLimits:Policies:public-kit:PermitLimit"] = "3" });
        using var app = brand.Anonymous();
        using var owner = await brand.OwnerAsync();

        var answers = new List<HttpStatusCode>();
        for (var read = 0; read < 5; read++)
            answers.Add((await app.GetAsync("/api/public/brand/tokens.css")).StatusCode);

        answers.Should().Equal(HttpStatusCode.OK, HttpStatusCode.OK, HttpStatusCode.OK, HttpStatusCode.TooManyRequests, HttpStatusCode.TooManyRequests);
        (await owner.GetAsync("/api/brand/draft")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    private static async Task<int> ReleaseAsync(HttpClient app) =>
        (await app.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/public/brand")).GetProperty("release").GetInt32();

    private sealed class QueryCounter : DbCommandInterceptor
    {
        private int count;

        public int Count => Volatile.Read(ref count);

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Interlocked.Increment(ref count);
            return ValueTask.FromResult(result);
        }

        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            Interlocked.Increment(ref count);
            return ValueTask.FromResult(result);
        }
    }

    private sealed class CountingLinks(TestFiles files) : IFileUrlsBroker
    {
        private int issued;

        public int Issued => Volatile.Read(ref issued);

        public Task<Result<SignedFileUrl>> IssueAsync(FileId id, UrlSpec spec, CancellationToken cancellationToken = default)
        {
            Interlocked.Increment(ref issued);
            return files.IssueAsync(id, spec, cancellationToken);
        }

        public Task<Result<Uri>> GetPublicUrlAsync(FileId id, int? width = null, CancellationToken cancellationToken = default) =>
            files.GetPublicUrlAsync(id, width, cancellationToken);
    }

    private sealed class FailingConsumers : IConsumerRepository
    {
        private int attempts;

        public int Attempts => Volatile.Read(ref attempts);

        public Task<IReadOnlyList<ConsumerEntity>> GetAllAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<ConsumerEntity>>([]);

        public Task UpsertAsync(ConsumerEntity consumer, CancellationToken ct)
        {
            Interlocked.Increment(ref attempts);
            throw new InvalidOperationException("The store is down.");
        }
    }
}
