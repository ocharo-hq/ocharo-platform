using OcharoEvents.Api.Events.Models;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Tests.Unit;

/// <summary><c>publishedSince</c> is read as WoD Events reads it: ISO 8601 with a <c>T</c>.</summary>
public sealed class EventsPublishedSinceTests
{
    [Theory]
    [InlineData("11/12/2026")]
    [InlineData("10:00")]
    [InlineData("2026-11-19")]
    [InlineData("2026-11-12 00:00:00Z")]
    [InlineData("2026-11-12T00:00:00.00000000000000000000000Z")]
    [InlineData("T")]
    public void PublishedSince_ShouldBeRefused_WhenItIsNoIsoInstant(string value)
    {
        var query = new TrackingQueryParameters { PublishedSince = value }.ToQuery();

        var error = query.Should().BeOfType<Result<TrackingQuery>.Failure>().Which.Error;
        error.Type.Should().Be(AppErrorType.Validation);
        error.Message.Should().StartWith("publishedSince");
    }

    [Theory]
    [InlineData("2026-11-12T00:00:00Z")]
    [InlineData("2026-11-12T05:00:00+05:00")]
    [InlineData("2026-11-12T00:00")]
    public void PublishedSince_ShouldCrossInUtc(string value)
    {
        var query = new TrackingQueryParameters { PublishedSince = value }.ToQuery();

        var instant = query.Should().BeOfType<Result<TrackingQuery>.Success>().Which.Value.PublishedSince!.Value;
        instant.Should().Be(new DateTimeOffset(2026, 11, 12, 0, 0, 0, TimeSpan.Zero));
        instant.Offset.Should().Be(TimeSpan.Zero);
    }
}
