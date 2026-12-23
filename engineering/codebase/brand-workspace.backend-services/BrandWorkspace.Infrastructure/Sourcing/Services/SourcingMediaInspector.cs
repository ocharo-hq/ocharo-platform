using WoD.Sdk.Beta.Be.Foundation.Errors;
using BrandWorkspace.Application.Foundation.Errors;
using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using BrandWorkspace.Application.Sourcing.Models;
using BrandWorkspace.Domain.Sourcing.Constants;
using BrandWorkspace.Infrastructure.Files.Extensions;
using WoD.Sdk.Beta.Be.Media.Images;

namespace BrandWorkspace.Infrastructure.Sourcing.Services;

/// <summary>
/// Identifies supplier media by content, bounds it, and derives previews and fingerprints from images.
/// </summary>
public sealed class SourcingMediaInspector(IImageService images)
{
    /// <summary>Holds the image bound the host gives the image service.</summary>
    public const int MaximumImageBytes = SourcingMediaConstants.MaximumImageBytes;

    /// <summary>Holds the pixel bound the host gives the image service.</summary>
    public const long MaximumPixels = SourcingMediaConstants.MaximumPixels;

    /// <summary>Holds the brands that make a file type box an MP4 video.</summary>
    private static readonly string[] Mp4Brands =
        ["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V "];

    /// <summary>Gets the content address of a file's bytes.</summary>
    public static string Hash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));

    /// <summary>Identifies the bytes by content, bounds them, and derives an image's preview and fingerprint.</summary>
    public async Task<InspectedMedia> InspectAsync(byte[] bytes, string sha256, CancellationToken token)
    {
        if (bytes.Length == 0) throw DeskErrors.Invalid("The file is empty.").ToException();
        if (bytes.AsSpan().StartsWith("%PDF-"u8))
        {
            if (bytes.Length > SourcingMediaConstants.MaximumPdfBytes)
                throw DeskErrors.TooLarge("PDFs must be at most 25 MiB.").ToException();
            return new InspectedMedia(bytes, sha256, "application/pdf", null, null, null, null, false, null);
        }
        if (bytes.Length >= 12 && bytes.AsSpan(4, 4).SequenceEqual("ftyp"u8))
        {
            RequireMp4(bytes);
            if (bytes.Length > SourcingMediaConstants.MaximumVideoBytes)
                throw DeskErrors.TooLarge("Videos must be at most 64 MiB.").ToException();
            return new InspectedMedia(bytes, sha256, "video/mp4", null, null, null, null, false, null);
        }
        if (bytes.Length > MaximumImageBytes) throw DeskErrors.TooLarge("Images must be at most 20 MiB.").ToException();
        try
        {
            ImageProbeResult probe = await images.ProbeAsync(new MemoryStream(bytes, false), token);
            string contentType = probe.Format switch
            {
                ImageFormat.Jpeg => "image/jpeg",
                ImageFormat.Png => "image/png",
                ImageFormat.Webp => "image/webp",
                _ => throw Unsupported()
            };
            if (probe.FrameCount > 1) throw DeskErrors.Invalid("Animated images are not supported.").ToException();
            if (probe.Width is < 1 or > SourcingMediaConstants.MaximumDimension
                || probe.Height is < 1 or > SourcingMediaConstants.MaximumDimension
                || (long)probe.Width * probe.Height > MaximumPixels)
                throw DeskErrors.Invalid("Use an image up to 8192 pixels per side and 50 megapixels.").ToException();
            ImageResult thumbnail = await images.ThumbnailAsync(bytes, token);
            ImageMetadataResult? metadata = await ReadMetadataAsync(bytes, token);
            ImageAnalysisResult analysis = await images.AnalyzeAsync(new MemoryStream(bytes, false), token);
            bool rotated = thumbnail.Width != thumbnail.Height
                && (thumbnail.Width > thumbnail.Height) != (probe.Width > probe.Height);
            return new InspectedMedia(
                bytes,
                sha256,
                contentType,
                rotated ? probe.Height : probe.Width,
                rotated ? probe.Width : probe.Height,
                thumbnail.Content.ToArray(),
                metadata?.TakenAtWithOffset?.ToUniversalTime(),
                metadata?.HasLocation ?? false,
                unchecked((long)analysis.PerceptualHash));
        }
        catch (ImageRejectedException)
        {
            throw Unsupported();
        }
    }

    private async Task<ImageMetadataResult?> ReadMetadataAsync(byte[] bytes, CancellationToken token)
    {
        try { return await images.ReadMetadataAsync(new MemoryStream(bytes, false), token); }
        catch (ImageRejectedException) { return null; }
    }

    /// <summary>Refuses a file type box that is not MP4, naming the format it is.</summary>
    private static void RequireMp4(ReadOnlySpan<byte> bytes)
    {
        // The box: its size, "ftyp", the major brand, a minor version, then the compatible brands.
        var major = Brand(bytes, 8);
        var refusal = major switch
        {
            "heic" or "heix" or "heim" or "heis" or "hevc" or "hevx" or "mif1" or "msf1" =>
                "HEIC images are not supported. Convert the photo to JPEG.",
            "avif" or "avis" => "AVIF images are not supported. Convert the image to JPEG, PNG or WebP.",
            "qt  " => "QuickTime MOV videos are not supported. Convert the video to MP4.",
            _ => null,
        };
        if (refusal is not null) throw DeskErrors.Invalid(refusal).ToException();
        if (Mp4Brands.Contains(major)) return;
        var end = (int)Math.Min(BinaryPrimitives.ReadUInt32BigEndian(bytes), (uint)bytes.Length);
        for (var at = 16; at + 4 <= end; at += 4)
            if (Mp4Brands.Contains(Brand(bytes, at))) return;
        throw Unsupported();
    }

    private static string Brand(ReadOnlySpan<byte> bytes, int at) => Encoding.ASCII.GetString(bytes.Slice(at, 4));

    private static AppException Unsupported() =>
        DeskErrors.Invalid("Only JPEG, PNG and WebP images, PDFs and MP4 videos are supported.").ToException();
}
