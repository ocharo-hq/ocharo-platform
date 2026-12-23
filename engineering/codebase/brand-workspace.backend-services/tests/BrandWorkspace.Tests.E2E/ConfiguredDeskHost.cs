using System.Collections.Concurrent;
using BrandWorkspace.Api;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Serilog.Core;
using Serilog.Events;
using SkiaSharp;
using WoD.Sdk.Beta.Be.Testing;

namespace BrandWorkspace.Tests.E2E;

/// <summary>A Desk test host with extra settings, replaced services and its log events captured.</summary>
internal static class ConfiguredDeskHost
{
    public static WebApiTestHost<ApiAssemblyMarker> Create(
        string connection,
        Dictionary<string, string?>? settings = null,
        Action<IServiceCollection>? services = null,
        CapturedEvents? events = null)
    {
        var configuration = new Dictionary<string, string?>
        {
            ["ConnectionStrings:Database"] = connection,
            ["AllowedHosts"] = "localhost;127.0.0.1",
        };
        foreach (var (key, value) in settings ?? [])
            configuration[key] = value;
        var factory = new WebApiTestHost<ApiAssemblyMarker>
        {
            ConfigureHostHook = builder => builder.UseEnvironment(Environments.Development).UseIdentitySettings(),
            ConfigureServicesHook = collection =>
            {
                DeskTestHost.Use(collection);
                services?.Invoke(collection);
                if (events is not null) collection.AddSingleton<ILogEventSink>(events);
            },
            ConfigureConfigurationHook = builder => builder.AddInMemoryCollection(configuration),
        };
        factory.Clock.SetUtcNow(DateTimeOffset.UtcNow);
        return factory;
    }

    /// <summary>A small PNG the preparation upload accepts.</summary>
    public static byte[] Png()
    {
        using var bitmap = new SKBitmap(8, 8);
        bitmap.Erase(SKColors.Navy);
        using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }
}

/// <summary>Holds the events a host logs, read back by event id.</summary>
internal sealed class CapturedEvents : ILogEventSink
{
    private readonly ConcurrentQueue<LogEvent> events = new();

    public void Emit(LogEvent logEvent) => events.Enqueue(logEvent);

    public IReadOnlyList<LogEvent> Of(int eventId) => events.Where(logEvent => IdOf(logEvent) == eventId).ToList();

    public static string Property(LogEvent logEvent, string name) =>
        logEvent.Properties[name] is ScalarValue scalar ? scalar.Value?.ToString() ?? "" : "";

    private static int IdOf(LogEvent logEvent) =>
        logEvent.Properties.TryGetValue("EventId", out var value) && value is StructureValue structure
        && structure.Properties.FirstOrDefault(property => property.Name == "Id")?.Value
            is ScalarValue { Value: int id }
            ? id
            : 0;
}
