using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using OcharoTrends.Application.Trends.Queries;
using OcharoTrends.Domain.Trends.Models;

namespace OcharoTrends.Infrastructure.Trends.Services;

public sealed partial class TrendLibrary
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly Dictionary<string, Video> videosById;

    public TrendLibrary(IConfiguration configuration, IHostEnvironment environment)
    {
        var seedPaths = configuration.GetSection("Trends:AdditionalSeedPaths").GetChildren()
            .Prepend(configuration.GetSection("Trends:SeedPath"));
        var videos = new List<Video>();
        videosById = new Dictionary<string, Video>(StringComparer.Ordinal);
        foreach (var seedPath in seedPaths)
        {
            var intake = Read<Intake>(seedPath, environment);
            if (intake is null) continue;

            var sourceVideos = intake.Videos
                ?? throw new InvalidDataException($"{seedPath.Path} must contain a videos array.");
            foreach (var video in sourceVideos)
            {
                if (video is null || !HasText(video.Id) || !HasText(video.Title) || !HasText(video.Creator)
                    || video.Format is not ("short" or "video") || !IsHttpsUrl(video.Url)
                    || !new Review(video.Status, video.Note).IsValid())
                    throw new InvalidDataException($"Each video in {seedPath.Path} needs an ID, title, creator, format and HTTPS source URL.");
                // Only a stored review has a version and a reviewer, never an intake file.
                var intakeVideo = video with { UpdatedAt = null, Reviewer = null };
                if (!videosById.TryAdd(video.Id, intakeVideo))
                    throw new InvalidDataException($"Duplicate intake video ID '{video.Id}' in {seedPath.Path}.");

                videos.Add(intakeVideo);
            }
        }
        Videos = videos;

        // Published guides are loaded from a separate snapshot with an array at the root.
        var guideSource = configuration.GetSection("Trends:PublishedGuidePath");
        var guides = Read<Guide?[]>(guideSource, environment) ?? [];
        var storyboardPath = configuration["Trends:StoryboardPath"];
        storyboardFolder = string.IsNullOrWhiteSpace(storyboardPath)
            ? null
            : Path.GetFullPath(storyboardPath, environment.ContentRootPath);
        PublishedGuides = guides.Select(guide => guide is null
            ? throw new InvalidDataException($"{guideSource.Path} holds a null guide.")
            : guide with { Storyboard = guide.Storyboard ?? [] }).ToArray();
        var slugs = new HashSet<string>(StringComparer.Ordinal);
        foreach (var guide in PublishedGuides)
        {
            if (!HasText(guide.Slug) || !slugs.Add(guide.Slug) || !HasText(guide.Title) || !HasText(guide.Summary)
                || guide.Kind is not ("trend" or "transition") || guide.Steps is not { Length: > 0 }
                || guide.Steps.Any(step => !HasText(step)) || guide.Examples is null
                || guide.Examples.Any(example => example is null || !HasText(example.Title) || !IsHttpsUrl(example.Url)
                    || example.StartSeconds < 0))
                throw new InvalidDataException(
                    $"Each guide in {guideSource.Path} needs a unique slug, title, kind, summary, steps and valid examples.");
            foreach (var frame in guide.Storyboard!)
            {
                if (frame is null || !HasText(frame.Caption) || !HasText(frame.Image)
                    || !FrameImage().IsMatch(frame.Image) || !frame.Image.StartsWith(guide.Slug + "/", StringComparison.Ordinal))
                    throw new InvalidDataException($"Storyboard frames of '{guide.Slug}' need a caption and an image named '{guide.Slug}/{{file}}.png|.jpg|.webp'.");
                if (storyboardFolder is null || !File.Exists(Path.Combine(storyboardFolder, frame.Image)))
                    throw new InvalidDataException($"Storyboard image '{frame.Image}' is missing; set Trends:StoryboardPath to the folder that holds it.");
                storyboardImages.Add(frame.Image);
            }
        }
    }

    private readonly string? storyboardFolder;
    private readonly HashSet<string> storyboardImages = new(StringComparer.Ordinal);

    internal IReadOnlyList<Video> Videos { get; }
    internal IReadOnlyList<Guide> PublishedGuides { get; }
    internal Video? FindVideo(string id) => videosById.GetValueOrDefault(id);

    /// <summary>Returns a storyboard image only when a published guide lists it, so the route never serves other files.</summary>
    internal StoryboardImage? FindStoryboardImage(string guide, string file)
    {
        var image = $"{guide}/{file}";
        if (storyboardFolder is null || !storyboardImages.Contains(image)) return null;

        var contentType = Path.GetExtension(file) switch
        {
            ".png" => "image/png",
            ".webp" => "image/webp",
            _ => "image/jpeg",
        };
        return new StoryboardImage(Path.Combine(storyboardFolder, image), contentType);
    }

    [GeneratedRegex("^[a-z0-9-]+/[a-z0-9-]+\\.(png|jpg|webp)$")]
    private static partial Regex FrameImage();

    private static T? Read<T>(IConfigurationSection source, IHostEnvironment environment) where T : class
    {
        var path = source.Value;
        if (string.IsNullOrWhiteSpace(path)) return null;

        using var stream = File.OpenRead(Path.GetFullPath(path, environment.ContentRootPath));
        return JsonSerializer.Deserialize<T>(stream, Json)
            ?? throw new InvalidDataException($"{source.Path} must contain JSON data.");
    }

    private static bool HasText(string? text) => !string.IsNullOrWhiteSpace(text);

    private static bool IsHttpsUrl(string? url) => Uri.TryCreate(url, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps && uri.UserInfo.Length == 0;

    private sealed record Intake(Video[] Videos);
}
