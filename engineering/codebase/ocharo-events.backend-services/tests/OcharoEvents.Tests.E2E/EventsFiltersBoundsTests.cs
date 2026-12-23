using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace OcharoEvents.Tests.E2E;

/// <summary>The longest names WoD Events holds save and read back through the route, fifty of each at once.</summary>
public sealed class EventsFiltersBoundsTests
{
    private static readonly string OwnPath = $"/api/organizations/{EventsTestIdentity.Organization}/me/events-filters";

    [Fact]
    public async Task Put_ShouldKeepFiftyNamesAtEventsOwnLimits()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        var cities = Enumerable.Range(0, 50).Select(index => index.ToString("D2") + new string('я', 198)).ToArray();
        var sources = Enumerable.Range(0, 50).Select(
            index => "@" + index.ToString("D2") + new string('я', 208)).ToArray();

        using var saved = await owner.PutAsJsonAsync(OwnPath, new { filters = new { cities, sources } });
        var read = await owner.GetFromJsonAsync<JsonElement>(OwnPath);

        saved.StatusCode.Should().Be(HttpStatusCode.OK);
        var filters = read.GetProperty("data").GetProperty("filters");
        filters.GetProperty("cities").EnumerateArray().Select(item => item.GetString()).Should().Equal(cities);
        filters.GetProperty("sources").EnumerateArray().Select(item => item.GetString()).Should().Equal(sources);
    }
}
