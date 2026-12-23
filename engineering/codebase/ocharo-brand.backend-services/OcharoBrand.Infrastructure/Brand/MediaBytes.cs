using System.Buffers.Binary;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Application.Brand.Errors;
using SkiaSharp;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Media.BackgroundRemoval;

namespace OcharoBrand.Infrastructure.Brand;

/// <summary>The checks every stored image passes, whichever store keeps it.</summary>
internal static class MediaBytes
{
    /// <summary>Returns the image's type, or refuses an empty, oversized, foreign or damaged upload.</summary>
    public static Result<string> Check(byte[] bytes, long maximumBytes)
    {
        if (bytes.Length == 0 || bytes.LongLength > maximumBytes)
            return Result<string>.Fail(BrandErrors.ImageTooLarge(maximumBytes));
        if (DetectType(bytes) is not { } type)
            return Result<string>.Fail(BrandErrors.ImageTypeUnsupported());
        // The guard refuses for one reason alone, so the size is read first to be named.
        var (width, height) = Dimensions(bytes);
        if (width > LogoConstants.MaxImageSide || height > LogoConstants.MaxImageSide || (long?)width * height > LogoConstants.MaxImagePixels)
            return Result<string>.Fail(BrandErrors.ImageDimensionsTooLarge());
        if (IsAnimatedPng(bytes))
            return Result<string>.Fail(BrandErrors.ImageInvalid());
        try
        {
            RasterImageGuard.Validate(
                bytes, (int)Math.Min(maximumBytes, int.MaxValue), LogoConstants.MaxImagePixels, LogoConstants.MaxImageSide);
        }
        catch (BackgroundRemovalException)
        {
            return Result<string>.Fail(BrandErrors.ImageInvalid());
        }

        return Result<string>.Ok(type);
    }

    /// <summary>Tells whether a route value is a lowercase SHA-256, the only key a stored file has.</summary>
    public static bool IsSha256(string value) => value.Length == 64 && value.All(char.IsAsciiHexDigitLower);

    /// <summary>Reads the image's pixel size from its header, without decoding it; none when it does not parse.</summary>
    public static (int? Width, int? Height) Dimensions(byte[] bytes)
    {
        using var data = SKData.CreateCopy(bytes);
        using var codec = SKCodec.Create(data);
        return codec is null ? (null, null) : (codec.Info.Width, codec.Info.Height);
    }

    /// <summary>The file extension Files checks the type against.</summary>
    public static string Extension(string contentType) => contentType switch
    {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        _ => "webp",
    };

    private static string? DetectType(ReadOnlySpan<byte> b)
    {
        if (b.Length > 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47) return "image/png";
        if (b.Length > 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "image/jpeg";
        if (b.Length > 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        return null;
    }

    /// <summary>Tells whether a PNG declares more than one frame, which Skia and the guard over it do not count.</summary>
    private static bool IsAnimatedPng(ReadOnlySpan<byte> bytes)
    {
        if (DetectType(bytes) != "image/png") return false;
        // A chunk is its size, its type, its data and a checksum; the frame count can stand only before the pixels.
        for (var at = 8L; at + 12 <= bytes.Length; at += 12L + BinaryPrimitives.ReadUInt32BigEndian(bytes[(int)at..]))
        {
            var chunk = bytes[(int)at..];
            if (chunk[4..8].SequenceEqual("IDAT"u8)) return false;
            if (chunk[4..8].SequenceEqual("acTL"u8)) return BinaryPrimitives.ReadUInt32BigEndian(chunk[8..]) > 1;
        }

        return false;
    }
}
