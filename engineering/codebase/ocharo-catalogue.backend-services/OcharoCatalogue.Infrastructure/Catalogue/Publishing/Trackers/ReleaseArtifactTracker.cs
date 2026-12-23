using System.Security.Cryptography;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Services;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Extensions;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.Trackers;

/// <summary>
/// Tracks the artifacts a preparation expects, checking and hashing each as it is claimed from the upload.
/// </summary>
/// <remarks>Each file is opened for its check, its hash and its store in turn, never held in memory.</remarks>
/// <param name="files">The uploaded files by name.</param>
/// <param name="artifacts">The checks each artifact passes.</param>
public sealed class ReleaseArtifactTracker(
    IReadOnlyDictionary<string, ReleaseUpload> files,
    IDesignArtifactValidator artifacts)
{
    private readonly List<(string Name, string Sha256, string Type, ReleaseUpload Upload)> stored = [];

    /// <summary>Gets the names of the artifacts claimed so far.</summary>
    public HashSet<string> Expected { get; } = new(StringComparer.Ordinal);

    /// <summary>Gets each claimed artifact's SHA-256 by name.</summary>
    public Dictionary<string, string> Links { get; } = new(StringComparer.Ordinal);

    /// <summary>Gets the claimed artifacts, in claim order.</summary>
    public IReadOnlyList<(string Name, string Sha256, string Type, ReleaseUpload Upload)> Stored
    {
        get
        {
            return stored;
        }
    }

    /// <summary>Claims a PNG page preview of <paramref name="ratio"/>.</summary>
    /// <param name="name">The artifact's name.</param>
    /// <param name="max">The most bytes it may hold.</param>
    /// <param name="ratio">The width-to-height ratio the saved page declares.</param>
    public void AddPng(
        string name,
        int max,
        double ratio)
    {
        var upload = Claim(name, max);
        using (var content = upload.OpenRead())
        {
            artifacts.ValidatePng(content, ratio);
        }

        Keep(
            name,
            "image/png",
            upload);
    }

    /// <summary>Claims a PDF of <paramref name="pages"/>.</summary>
    /// <param name="name">The artifact's name.</param>
    /// <param name="max">The most bytes it may hold.</param>
    /// <param name="pages">The page sizes the saved design declares.</param>
    public void AddPdf(
        string name,
        int max,
        IReadOnlyList<CataloguePdfPageSize> pages)
    {
        var upload = Claim(name, max);
        using (var content = upload.OpenRead())
        {
            artifacts.ValidatePdf(content, pages);
        }

        Keep(
            name,
            "application/pdf",
            upload);
    }

    private ReleaseUpload Claim(string name, int max)
    {
        Expected.Add(name);
        DesignRuleExtensions.Require(
            files.TryGetValue(name, out var upload) && upload.Length > 0 && upload.Length <= max,
            $"Missing or oversized catalogue artifact: {name}.");
        return upload!;
    }

    private void Keep(
        string name,
        string type,
        ReleaseUpload upload)
    {
        using var content = upload.OpenRead();
        var hash = Convert.ToHexStringLower(SHA256.HashData(content));
        stored.Add((name, hash, type, upload));
        Links[name] = hash;
    }
}
