using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Services;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Extensions;
using SkiaSharp;
using UglyToad.PdfPig;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.Validators;

/// <summary>Validates a release's rendered PDFs and page images against the pages the design declares.</summary>
public sealed class DesignArtifactValidator : IDesignArtifactValidator
{
    private const int PdfBufferBytes = 64 * 1024;

    /// <inheritdoc />
    public void ValidatePdf(Stream content, IReadOnlyList<CataloguePdfPageSize> expectedPages)
    {
        DesignRuleExtensions.Require(IsCompletePdf(content), "Catalogue PDF is incomplete.");
        try
        {
            // The parser reads single bytes, so a buffer stands between it and the file.
            using var buffered = new BufferedStream(content, PdfBufferBytes);
            using var pdf = PdfDocument.Open(buffered, new ParsingOptions { UseLenientParsing = false });
            DesignRuleExtensions.Require(
                !pdf.IsEncrypted && expectedPages.Count is > 0 and <= 100 && pdf.NumberOfPages == expectedPages.Count,
                "PDF page count differs from the prepared catalogue.");
            for (var index = 0; index < expectedPages.Count; index++)
            {
                var page = pdf.GetPage(index + 1);
                var expected = expectedPages[index];
                var widthMm = (double)page.Width * 25.4 / 72;
                var heightMm = (double)page.Height * 25.4 / 72;
                DesignRuleExtensions.Require(
                    Math.Abs(widthMm - expected.WidthMm) <= 1 && Math.Abs(heightMm - expected.HeightMm) <= 1,
                    "PDF page dimensions differ from the saved design.");
            }
        }
        catch (AppException)
        {
            throw;
        }
        catch (Exception exception) when (
            exception is not OutOfMemoryException && exception is not StackOverflowException)
        {
            var error = CatalogueErrors.Invalid(
                "Catalogue PDF could not be parsed. Render it again from the saved design.");
            throw error.ToException(exception);
        }
    }

    /// <inheritdoc />
    public void ValidatePng(Stream content, double ratio)
    {
        ReadOnlySpan<byte> end = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];
        DesignRuleExtensions.Require(
            Tail(content, end.Length).AsSpan().SequenceEqual(end),
            "Catalogue PNG has an invalid ending.");
        using var data = SKData.Create(content);
        using var codec = SKCodec.Create(data);
        DesignRuleExtensions.Require(
            codec is not null && codec.EncodedFormat == SKEncodedImageFormat.Png,
            "Catalogue page previews must be PNG images.");
        var info = codec!.Info;
        DesignRuleExtensions.Require(
            info.Width is > 0 and <= 8192
            && info.Height is > 0 and <= 8192
            && (long)info.Width * info.Height <= 32_000_000
            && codec.FrameCount <= 1,
            "Catalogue previews must be single images up to 8192 pixels and 32 megapixels.");
        DesignRuleExtensions.Require(
            Math.Abs((double)info.Width / info.Height / ratio - 1) <= 0.02,
            "Page preview proportions differ from the saved page dimensions.");
        var decodedInfo = new SKImageInfo(
            info.Width,
            info.Height,
            SKColorType.Rgba8888,
            SKAlphaType.Premul);
        using var decoded = new SKBitmap(decodedInfo);
        DesignRuleExtensions.Require(
            codec.GetPixels(decoded.Info, decoded.GetPixels()) == SKCodecResult.Success,
            "Catalogue PNG could not be completely decoded.");
    }

    private static bool IsCompletePdf(Stream content)
    {
        Span<byte> head = stackalloc byte[5];
        return content.ReadAtLeast(head, head.Length, false) == head.Length
            && head.SequenceEqual("%PDF-"u8)
            && Tail(content, 1024).AsSpan().IndexOf("%%EOF"u8) >= 0;
    }

    // The last bytes of a file, all of a shorter one; the stream goes back to its start.
    private static byte[] Tail(Stream content, int count)
    {
        var tail = new byte[Math.Min(count, content.Length)];
        content.Seek(-tail.Length, SeekOrigin.End);
        content.ReadExactly(tail);
        content.Position = 0;
        return tail;
    }
}
