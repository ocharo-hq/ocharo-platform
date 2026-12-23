using System.Text.Json;
using WoD.Sdk.Beta.Be.Foundation.Configuration.ConfigCheck;

namespace OcharoCatalogue.Tests.Integration;

/// <summary><c>config check</c> and the boot over the <c>Catalogue</c> and <c>Files</c> settings.</summary>
public sealed class HostSettingsCheckTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task ConfigCheck_ShouldPass_WhenEverySettingIsBound()
    {
        var (exit, result) = await CheckAsync(
            ("Catalogue:SourceRoot", "/srv/products"),
            ("Catalogue:SeedOnEmpty", "false"),
            ("Catalogue:PreviewSize", "900"),
            ("Catalogue:MaximumImageBytes", "1048576"),
            ("Catalogue:TrustedOrigins:0", "https://localhost:8282"),
            ("Files:BaseUrl", TestFiles.Url));

        exit.Should().Be(0, result.GetRawText());
        result.GetProperty("invalid").GetArrayLength().Should().Be(0);
        result.GetProperty("unknown").GetArrayLength().Should().Be(0);
    }

    [Theory]
    [InlineData("Files:BaseUrl", "files.example.test", "Files:BaseUrl")]
    [InlineData("Files:BaseUrl", "ftp://files.example.test/", "Files:BaseUrl")]
    [InlineData("Catalogue:DataRoot", " ", "Catalogue:DataRoot")]
    [InlineData("Catalogue:PreviewSize", "0", "Catalogue:PreviewSize")]
    [InlineData("Catalogue:MaximumImageBytes", "0", "Catalogue:MaximumImageBytes")]
    [InlineData("Catalogue:TrustedOrigins:0", "https://localhost:8282/", "Catalogue:TrustedOrigins")]
    [InlineData("Catalogue:TrustedOrigins:0", "http://localhost:8282", "Catalogue:TrustedOrigins")]
    [InlineData("Catalogue:OrganizationId", "00000000-0000-0000-0000-000000000000", "Catalogue:OrganizationId")]
    public async Task ConfigCheck_ShouldNameTheSetting_WhenItsValueBreaksARule(string key, string value, string setting)
    {
        var (exit, result) = await CheckAsync((key, value));

        exit.Should().Be(1, result.GetRawText());
        result.GetProperty("invalid").EnumerateArray()
            .Select(finding => finding.GetProperty("setting").GetString())
            .Should().Contain(setting);
    }

    [Theory]
    [InlineData("Catalogue:Retired")]
    [InlineData("Files:ApiKey")]
    public async Task ConfigCheck_ShouldNameTheKey_WhenNoSettingBindsIt(string key)
    {
        var (exit, result) = await CheckAsync((key, "value"));

        exit.Should().Be(1, result.GetRawText());
        result.GetProperty("unknown").EnumerateArray().Select(name => name.GetString()).Should().Contain(key);
    }

    [Theory]
    [InlineData("Catalogue:TrustedOrigins:0", "https://localhost:8282/")]
    [InlineData("Catalogue:PreviewSize", "0")]
    public async Task Host_ShouldRefuseToBoot_WhenASettingBreaksARule(string key, string value)
    {
        await using var host = CatalogueHost.Create(new Dictionary<string, string?> { [key] = value });

        FluentActions.Invoking(() => host.Factory.CreateClient()).Should().Throw<Exception>();
    }

    private static async Task<(int Exit, JsonElement Result)> CheckAsync(params (string Key, string Value)[] changes)
    {
        var settings = new Dictionary<string, string?>(CatalogueSignIn.Settings);
        foreach (var (key, value) in changes)
            settings[key] = value;
        await using var harness = await CatalogueHarness.CreateAsync(settings: settings);
        using var output = new StringWriter();

        var exit = await ConfigCheckCommand.RunAsync(
            harness.Services, "ocharo-catalogue", ["config", "check"], output, TextWriter.Null, Ct);

        var line = output.ToString().Split('\n', StringSplitOptions.RemoveEmptyEntries).Last();
        return (exit, JsonDocument.Parse(line[line.IndexOf('{')..]).RootElement.Clone());
    }
}
