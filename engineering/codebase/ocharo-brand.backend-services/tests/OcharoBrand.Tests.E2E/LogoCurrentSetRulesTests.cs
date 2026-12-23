using System.Net;
using System.Net.Http.Json;

namespace OcharoBrand.Tests.E2E;

/// <summary>Pointing a slot checks its input before any read.</summary>
public sealed class LogoCurrentSetRulesTests
{
    [Fact]
    public async Task SetCurrent_ShouldAnswer400NamingTheSlot_WhenTheSlotIsUnknown()
    {
        await using var brand = new SeededBrand();
        using var owner = await brand.OwnerAsync();

        using var set = await owner.PostAsJsonAsync("/api/brand/logos/banner/current", new { expectedRevision = 1, versionId = "missing" });

        set.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await set.Content.ReadAsStringAsync()).Should().Contain("Unknown logo slot");
    }
}
