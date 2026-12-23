using System.Collections.Concurrent;
using Serilog.Core;
using Serilog.Events;
using Serilog.Formatting.Display;

namespace OcharoEvents.Tests.Harness;

/// <summary>Records every host log event, so a test can read what startup and a request write.</summary>
internal sealed class CapturedLogs : ILogEventSink
{
    private static readonly MessageTemplateTextFormatter Message = new("{Message:lj}");

    public ConcurrentQueue<(LogEventLevel Level, string Message)> Entries { get; } = new();

    private ConcurrentQueue<LogEvent> Events { get; } = new();

    /// <summary>Gets the events logged with one event id.</summary>
    /// <param name="eventId">The id the source-generated log method declares.</param>
    /// <returns>The events, in order.</returns>
    public IReadOnlyList<LogEvent> WithEventId(int eventId) =>
        Events.Where(log => log.Properties.TryGetValue("EventId", out var value)
            && value is StructureValue structure
            && structure.Properties.Any(part => part is { Name: "Id", Value: ScalarValue { Value: int id } }
                && id == eventId))
            .ToList();

    public void Emit(LogEvent logEvent)
    {
        Events.Enqueue(logEvent);
        using var text = new StringWriter();
        Message.Format(logEvent, text);
        Entries.Enqueue((logEvent.Level, text.ToString()));
    }
}
