using System.Net;

namespace OcharoBrand.Tests.E2E;

/// <summary>B12, B15: an unpublishable seed or a wrong setting stops every boot by name, never a request.</summary>
public sealed class SeedAndSettingsBootTests : IAsyncLifetime
{
    private readonly FilesWorkspace workspace = new();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await workspace.DisposeAsync();

    [Fact]
    public async Task Boot_ShouldStopEveryTimeNamingTheMissingLogo_WhenTheSeedFolderCannotPublish()
    {
        var folder = Path.Combine(workspace.Root, "dark-only");
        Directory.CreateDirectory(folder);
        await File.WriteAllBytesAsync(Path.Combine(folder, "och-logo-white-transparent-v1.png"), TestArtwork.Png(110));

        var first = Boot(new() { ["Brand:SeedLogoRoot"] = folder });
        var second = Boot(new() { ["Brand:SeedLogoRoot"] = folder });
        var complete = Boot([]);

        first.Should().Contain("Brand:SeedLogoRoot").And.Contain("och-logo-approved-ivory-v1.png");
        second.Should().Be(first);
        complete.Should().BeNull();
        using var app = BrandTestIdentity.Anonymous(workspace.LocalHost());
        (await app.GetAsync("/api/public/brand")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData("Files:BaseUrl", "abc", "Files:BaseUrl")]
    [InlineData("Files:BaseUrl", "ftp://files.example.test/", "Files:BaseUrl")]
    [InlineData("Brand:MaximumImageBytes", "0", "MaximumImageBytes")]
    [InlineData("Brand:PreviewSize", "0", "PreviewSize")]
    [InlineData("Brand:DataRoot", "", "DataRoot")]
    public void Boot_ShouldStopNamingTheSetting_WhenItsValueIsWrong(string key, string value, string named)
    {
        Boot(new() { [key] = value }).Should().Contain(named);
    }

    /// <summary>Starts a host over the workspace's store; the failure's text, or none when it starts.</summary>
    private string? Boot(Dictionary<string, string?> settings)
    {
        var factory = workspace.Factory(settings, _ => { });
        return Record.Exception(() => BrandTestIdentity.Anonymous(factory).Dispose())?.Message;
    }
}
