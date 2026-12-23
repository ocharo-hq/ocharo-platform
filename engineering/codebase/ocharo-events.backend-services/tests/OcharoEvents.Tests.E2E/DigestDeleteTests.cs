using System.Net;

namespace OcharoEvents.Tests.E2E;

/// <summary>A digest delete names the revision the page read; without one it is refused before WoD Events.</summary>
public sealed class DigestDeleteTests
{
    [Fact]
    public async Task Delete_ShouldAnswer400_WithoutAnExpectedRevision_AndNeverReachEvents()
    {
        var digests = new FakeDigestsBroker();
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), digests: digests);
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        using var response = await owner.DeleteAsync(
            $"/api/organizations/{EventsTestIdentity.Organization}/delivery"
            + "/api/events/v1/catalogs/ocharo-fashion/digests/"
            + Guid.NewGuid());

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).Should().Contain("expectedRevision: required.");
        digests.Catalogs.Should().BeEmpty();
    }
}
