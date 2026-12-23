using System.Net;
using System.Net.Http.Json;

namespace OcharoBrand.Tests.E2E;

/// <summary>A window is judged to the store's microsecond: an empty one is refused, never a server error.</summary>
public sealed class AppearanceWindowTests
{
    [Theory]
    [InlineData(1, 9, HttpStatusCode.BadRequest)]
    [InlineData(1, 11, HttpStatusCode.OK)]
    public async Task Save_ShouldCutBothTimesToMicrosecondsBeforeTheCheck(int startTicks, int endTicks, HttpStatusCode expected)
    {
        await using var brand = new SeededBrand();
        using var owner = await brand.OwnerAsync();
        var tomorrow = new DateTimeOffset(brand.Time.GetUtcNow().UtcDateTime.Date.AddDays(1), TimeSpan.Zero);
        var body = new { name = "Blink", startsAt = tomorrow.AddTicks(startTicks), endsAt = tomorrow.AddTicks(endTicks), accentHex = "#1f7a4d" };

        using var saved = await owner.PostAsJsonAsync("/api/brand/appearances", body);

        saved.StatusCode.Should().Be(expected);
    }
}
