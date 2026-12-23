using System.Collections.Concurrent;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using OcharoCatalogue.Application.Catalogue.Collections.Models;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Importing.Commands;
using OcharoCatalogue.Application.Catalogue.Importing.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Media.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>The events that say what became public or waits, what an import did, why file ids stayed empty.</summary>
public sealed class CatalogueLogEventTests : IAsyncDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    private readonly string source = Path.Combine(Path.GetTempPath(), "ocharo-catalogue-source", Guid.NewGuid().ToString("N"));
    private readonly MeteredFiles files = new();
    private readonly CatalogueHost host;
    private readonly WebApplicationFactory<Program> onFiles;
    private readonly WebApplicationFactory<Program> factory;

    public CatalogueLogEventTests()
    {
        CatalogueHarness.WriteWorkspaceProduct(source, "nimcha-v06", "nimcha", 110_000, 60_000, 20);
        host = CatalogueHost.Create(new Dictionary<string, string?>
        {
            ["Files:BaseUrl"] = TestFiles.Url,
            ["Catalogue:SourceRoot"] = source,
        });
        onFiles = files.Under(host);
        factory = onFiles.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<ConcurrentQueue<LogEvent>>();
            services.Replace(ServiceDescriptor.Singleton(typeof(ILogger<>), typeof(Recorder<>)));
        }));
    }

    public async ValueTask DisposeAsync()
    {
        await factory.DisposeAsync();
        await onFiles.DisposeAsync();
        await host.DisposeAsync();
        Directory.Delete(source, true);
    }

    [Fact]
    public async Task Publishing_ShouldNameTheReleaseAndItsDesign_WhenItGoesPublicAndBack()
    {
        var seeder = new ReleaseSeeder(factory.Services);
        await seeder.SeedProductAsync(81);
        var release = await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id);

        await seeder.PublishAsync(release);
        await seeder.Releases.WithdrawAsync(release.DesignId, 1, Ct);

        var published = Single(8287);
        published.Level.Should().Be(LogLevel.Information);
        published.Values.Should().Contain("ReleaseId", release.Id).And.Contain("DesignId", release.DesignId).And.Contain("Locale", "en");
        Single(8288).Values.Should().Contain("DesignId", release.DesignId);
    }

    [Fact]
    public async Task Boot_ShouldCountWhatWaits_WhenAPersonSavedSinceTheLiveRelease()
    {
        var client = new CatalogueClient(factory.Services);
        await new ReleaseSeeder(factory.Services).PublishProductAsync();
        await new TestSettings(client).SaveAsync(CatalogueSettings.Default() with { PriceNote = "Ask us", BrandName = "Test" }, 0, Ct);
        await new TestCollections(client).SaveAsync(null, new CollectionInput(null, null, new("Bahor", null, null), null, [], true, 0), Ct);
        await using var scope = factory.Services.CreateAsyncScope();

        await scope.ServiceProvider.GetRequiredService<SystemProductReleaseService>().EnsureAsync(Ct);

        var waiting = Single(8297);
        waiting.Level.Should().Be(LogLevel.Warning);
        waiting.Values.Should().Contain("Changes", 3);
    }

    [Fact]
    public async Task Import_ShouldCountWhatItDid_WhenItEnds()
    {
        await new CatalogueClient(factory.Services).SendAsync(new WorkspaceImportCommand { Input = new ImportInput() }, Ct);

        var imported = Single(8289);
        imported.Level.Should().Be(LogLevel.Information);
        imported.Values.Should().Contain("ScannedCount", 1).And.Contain("InsertedCount", 1).And.Contain("WarningCount", 1);
    }

    [Fact]
    public async Task Backfill_ShouldSayWhy_WhenFilesRefusesTheListing()
    {
        await using var scope = factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ICatalogueRepository>().AddMediaIfAbsentAsync(
            new MediaBlobRecord { Sha256 = new string('a', 64), ContentType = "image/png", ByteLength = 1, BlobPath = "media/aa" },
            Ct);
        files.Unavailable = true;

        await scope.ServiceProvider.GetRequiredService<FilesMediaBackfillService>().RunAsync(Ct);

        var refused = Single(8285);
        refused.Level.Should().Be(LogLevel.Warning);
        refused.Values.Should().Contain("ErrorType", AppErrorType.ExternalUnavailable);
    }

    private LogEvent Single(int id)
    {
        return factory.Services.GetRequiredService<ConcurrentQueue<LogEvent>>().Should().ContainSingle(entry => entry.Id == id).Subject;
    }

    /// <summary>One recorded event.</summary>
    public sealed record LogEvent(int Id, LogLevel Level, IReadOnlyDictionary<string, object?> Values);

    /// <summary>A logger that keeps each event's id, level and named values.</summary>
    public sealed class Recorder<T>(ConcurrentQueue<LogEvent> events) : ILogger<T>
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            var values = (state as IEnumerable<KeyValuePair<string, object?>> ?? [])
                .DistinctBy(value => value.Key)
                .ToDictionary(value => value.Key, value => value.Value);
            events.Enqueue(new LogEvent(eventId.Id, logLevel, values));
        }
    }
}
