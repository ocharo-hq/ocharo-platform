using AwesomeAssertions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using OcharoTrends.Infrastructure.Trends.Services;
using Xunit;

namespace OcharoTrends.Tests.Unit;

public sealed class TrendLibraryTests : IDisposable
{
    private const string GuideStart = """
        {"slug":"shoe-sweep","title":"Shoe sweep","kind":"trend","summary":"Move.","steps":["Start."],
        """;
    private const string Video = """
        {"id":"video-1","title":"A technique","creator":"Creator","format":"short","url":"https://example.test/watch"
        """;

    private readonly DirectoryInfo directory = Directory.CreateTempSubdirectory("ocharo-trends-unit-");

    [Theory]
    [InlineData("[null]")]
    [InlineData("[" + GuideStart + "\"examples\":[null]}]")]
    public void Load_ShouldNameTheSetting_WhenAGuideOrExampleIsNull(string guides)
    {
        var load = () => Load(("Trends:PublishedGuidePath", guides));

        load.Should().Throw<InvalidDataException>().WithMessage("*Trends:PublishedGuidePath*");
    }

    [Fact]
    public void Load_ShouldRefuse_WhenTwoVideosShareAnId()
    {
        var load = () => Load(("Trends:SeedPath", "{\"videos\":[" + Video + "}," + Video + "}]}"));

        load.Should().Throw<InvalidDataException>().WithMessage("*video-1*");
    }

    [Fact]
    public void Load_ShouldDropAVersionAndReviewer_WhenAnIntakeFileStatesThem()
    {
        var library = Load(("Trends:SeedPath", "{\"videos\":[" + Video
            + ",\"updatedAt\":\"2026-01-01T00:00:00Z\",\"reviewer\":{\"subject\":\"s\",\"name\":\"n\"}}]}"));

        var video = library.Videos.Should().ContainSingle().Subject;
        video.UpdatedAt.Should().BeNull();
        video.Reviewer.Should().BeNull();
        library.FindVideo("video-1").Should().Be(video);
    }

    public void Dispose() => directory.Delete(recursive: true);

    private TrendLibrary Load(params (string Key, string Json)[] files)
    {
        var settings = files.Select((file, index) =>
        {
            var path = Path.Combine(directory.FullName, $"{index}.json");
            File.WriteAllText(path, file.Json);
            return new KeyValuePair<string, string?>(file.Key, path);
        });
        return new TrendLibrary(new ConfigurationBuilder().AddInMemoryCollection(settings.ToArray()).Build(),
            new Host(directory.FullName));
    }

    private sealed class Host(string root) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Development";
        public string ApplicationName { get; set; } = "tests";
        public string ContentRootPath { get; set; } = root;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
