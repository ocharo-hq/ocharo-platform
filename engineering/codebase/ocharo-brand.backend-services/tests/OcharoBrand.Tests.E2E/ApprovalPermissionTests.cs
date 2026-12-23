using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace OcharoBrand.Tests.E2E;

/// <summary>B1: an editor changes the draft; what can reach consumers needs <c>brand:approve</c>.</summary>
public sealed class ApprovalPermissionTests : IAsyncLifetime
{
    private readonly SeededBrand brand = new();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await brand.DisposeAsync();

    [Fact]
    public async Task AppearanceWrites_ShouldAnswer403AndLeaveTheKitAlone_WhenEditorLacksApproval()
    {
        using var editor = await brand.EditorAsync();
        using var owner = await brand.OwnerAsync();
        var now = brand.Time.GetUtcNow();
        var scheduled = await SeededBrand.DataAsync(await owner.PostAsJsonAsync("/api/brand/appearances",
            new { name = "Later", startsAt = now.AddDays(5), endsAt = now.AddDays(6), accentHex = "#112233" }));
        var id = scheduled.GetProperty("id").GetString();

        using var created = await editor.PostAsJsonAsync("/api/brand/appearances",
            new { name = "Now", startsAt = now.AddHours(-1), endsAt = now.AddDays(1), accentHex = "#ff0000" });
        using var edited = await editor.PostAsJsonAsync("/api/brand/appearances",
            new { id, expectedRevision = 1, name = "Now", startsAt = now.AddHours(-1), endsAt = now.AddDays(1), accentHex = "#ff0000" });
        using var cancelled = await editor.PostAsJsonAsync($"/api/brand/appearances/{id}/cancel", new { expectedRevision = 1 });
        var tokens = await editor.GetStringAsync("/api/public/brand/tokens.css");

        foreach (var refused in new[] { created, edited, cancelled })
        {
            refused.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await SeededBrand.BrandCodeAsync(refused)).Should().Be("approval_permission_required");
        }

        tokens.Should().NotContain("#ff0000");
        var stored = (await SeededBrand.GetAsync(owner, "/api/brand/appearances")).EnumerateArray().Single();
        stored.GetProperty("name").GetString().Should().Be("Later");
        stored.GetProperty("status").GetString().Should().Be("scheduled");
    }

    [Fact]
    public async Task LogoStatus_ShouldAnswer403ToApproveAnd200ToReturnToDraft_WhenEditorLacksApproval()
    {
        using var editor = await brand.EditorAsync();
        using var owner = await brand.OwnerAsync();
        var logos = (await SeededBrand.GetAsync(owner, "/api/brand/draft")).GetProperty("logos").EnumerateArray().ToList();
        var draft = logos.First(logo => logo.GetProperty("slot").GetString() == "on-light").GetProperty("id").GetString();
        var approved = logos.First(logo => logo.GetProperty("slot").GetString() == "master").GetProperty("id").GetString();

        using var refused = await editor.PostAsJsonAsync($"/api/brand/logos/versions/{draft}/status", new { status = "approved" });
        using var returned = await editor.PostAsJsonAsync($"/api/brand/logos/versions/{approved}/status", new { status = "draft" });
        using var accepted = await owner.PostAsJsonAsync($"/api/brand/logos/versions/{draft}/status", new { status = "approved" });

        refused.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await SeededBrand.BrandCodeAsync(refused)).Should().Be("approval_permission_required");
        returned.StatusCode.Should().Be(HttpStatusCode.OK);
        (await accepted.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("data").GetProperty("status").GetString().Should().Be("approved");
    }
}
