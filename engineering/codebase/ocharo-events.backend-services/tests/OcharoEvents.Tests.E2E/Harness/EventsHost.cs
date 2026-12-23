using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Serilog.Core;
using WoD.Sdk.Beta.Be.Events.Calendar;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Events.Intake;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Events.Workflows;
using WoD.Sdk.Beta.Be.Files.Urls;

namespace OcharoEvents.Tests.Harness;

/// <summary>An isolated Events host with its own database and test sign-in, over the fakes passed.</summary>
internal sealed class EventsHost : IAsyncDisposable
{
    /// <summary>The WoD Events address the test hosts are configured with; the fake brokers answer for it.</summary>
    public const string EventsUrl = "https://events.example.test/";

    private EventsHost(WebApplicationFactory<Program> factory) => Factory = factory;

    public WebApplicationFactory<Program> Factory { get; }

    /// <summary>Builds a host that boots as deployed, or as a local run in <c>Development</c>.</summary>
    /// <param name="settings">Settings applied last; a null clears a default.</param>
    /// <param name="events">The fake Events brokers.</param>
    /// <param name="environment">The host environment's name.</param>
    /// <param name="database">An existing database; a fresh one when null.</param>
    /// <param name="logs">Where the log events go.</param>
    /// <param name="digests">The fake digests broker.</param>
    /// <param name="files">The fake Files broker.</param>
    /// <param name="services">Further service changes.</param>
    /// <returns>The host.</returns>
    public static EventsHost Create(
        IReadOnlyDictionary<string, string?> settings,
        RecordingEventsBrokers? events = null,
        string environment = "Testing",
        string? database = null,
        CapturedLogs? logs = null,
        FakeDigestsBroker? digests = null,
        FakeFileUrlsBroker? files = null,
        Action<IServiceCollection>? services = null)
    {
        var configuration = EventsTestIdentity.Settings(database);
        foreach (var (key, value) in settings)
            configuration[key] = value;
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment(environment);
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(configuration));
            builder.ConfigureServices(collection =>
            {
                EventsTestIdentity.Use(collection);
                if (logs is not null) collection.AddSingleton<ILogEventSink>(logs);
            });
            builder.ConfigureTestServices(collection =>
            {
                services?.Invoke(collection);
                if (digests is not null) collection.AddSingleton<IEventDigestsBroker>(digests);
                if (files is not null) collection.AddSingleton<IFileUrlsBroker>(files);
                if (events is null) return;
                collection.AddSingleton<IEventTrackingBroker>(events);
                collection.AddSingleton<ICatalogEventsBroker>(events);
                collection.AddSingleton<IEventWorkflowsBroker>(events);
                collection.AddSingleton<IEventCalendarBroker>(events);
                collection.AddSingleton<IEventIntakeBroker>(events);
            });
        });
        return new EventsHost(factory);
    }

    public ValueTask DisposeAsync() => Factory.DisposeAsync();
}
