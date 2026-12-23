using AwesomeAssertions;
using BrandWorkspace.Infrastructure.Sourcing.Services;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using Xunit;

namespace BrandWorkspace.Tests.Unit;

/// <summary>Tells MP4 videos from the other files that share their box layout, and bounds file names.</summary>
public sealed class SourcingMediaInspectorTests
{
    /// <summary>The container path never decodes an image, so it needs no image service.</summary>
    private readonly SourcingMediaInspector _inspector = new(null!);

    [Theory]
    [InlineData("heic", "mif1heic", "HEIC")]
    [InlineData("mif1", "heic", "HEIC")]
    [InlineData("avif", "mif1miaf", "AVIF")]
    [InlineData("qt  ", "qt  ", "QuickTime")]
    [InlineData("abcd", "efgh", "MP4")]
    public async Task Inspect_ShouldRefuseAFileTypeBoxThatIsNotMp4(string major, string compatible, string named)
    {
        var inspect = () => _inspector.InspectAsync(FileTypeBox(major, compatible), "hash", CancellationToken.None);

        (await inspect.Should().ThrowAsync<AppException>()).Which.Message.Should().Contain(named);
    }

    [Theory]
    [InlineData("mp42", "mp42isom")]
    [InlineData("M4V ", "M4V ")]
    [InlineData("dash", "iso6mp41")]
    public async Task Inspect_ShouldAcceptTheMp4Family(string major, string compatible)
    {
        var media = await _inspector.InspectAsync(FileTypeBox(major, compatible), "hash", CancellationToken.None);

        media.ContentType.Should().Be("video/mp4");
    }

    [Fact]
    public void OriginalName_ShouldNotCutAPairInHalf()
    {
        var name = new SourcingValidationService().OriginalName(new string('a', 254) + "\U0001F9F5.png");

        name.Should().Be(new string('a', 254));
    }

    [Fact]
    public void Supplier_ShouldRefuseAWebsiteWithAControlCharacter()
    {
        var supplier = () => new SourcingValidationService()
            .Supplier("Name", null, null, null, "https://example.test/a\0b", null);

        supplier.Should().Throw<AppException>();
    }

    private static byte[] FileTypeBox(string major, string compatible)
    {
        var length = 16 + compatible.Length;
        return
        [
            0, 0, 0, (byte)length,
            .. "ftyp"u8,
            .. System.Text.Encoding.ASCII.GetBytes(major),
            0, 0, 0, 0,
            .. System.Text.Encoding.ASCII.GetBytes(compatible),
        ];
    }
}
