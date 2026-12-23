using System.Buffers.Binary;
using System.Net;
using System.Text.Json;

namespace OcharoBrand.Tests.E2E;

/// <summary>Only a complete picture of one frame is accepted, and the refusal says that and no size limit.</summary>
public sealed class ImageFrameTests : IAsyncLifetime
{
    private const string Refusal = "Use a complete single-frame PNG, JPEG or WebP image.";
    private readonly SeededBrand brand = new();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await brand.DisposeAsync();

    [Fact]
    public async Task Upload_ShouldAnswer400AndStoreNothing_WhenThePngIsAnimated()
    {
        using var owner = await brand.OwnerAsync();
        var bytes = WithFrames(TestArtwork.Png(120), 2);

        using var refused = await SeededBrand.UploadAsync(owner, "on-light", bytes);
        using var stored = await owner.GetAsync($"/api/brand/media/{TestArtwork.Sha(bytes)}");

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await DetailAsync(refused)).Should().Be(Refusal);
        stored.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Upload_ShouldAcceptThePng_WhenItDeclaresOneFrame()
    {
        using var owner = await brand.OwnerAsync();

        using var accepted = await SeededBrand.UploadAsync(owner, "on-light", WithFrames(TestArtwork.Png(121), 1));

        accepted.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Upload_ShouldNameNoSizeLimit_WhenTheFileIsCutShort()
    {
        using var owner = await brand.OwnerAsync();
        var bytes = TestArtwork.Png(122);

        using var refused = await SeededBrand.UploadAsync(owner, "on-light", bytes[..(bytes.Length / 2)]);

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await DetailAsync(refused)).Should().Be(Refusal);
    }

    private static async Task<string?> DetailAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString();

    /// <summary>Declares <paramref name="frames"/> in a still PNG, each a copy of its one picture.</summary>
    private static byte[] WithFrames(byte[] png, int frames)
    {
        var at = 8;
        while (!png.AsSpan(at + 4, 4).SequenceEqual("IDAT"u8)) at += Length(png, at);
        var end = at + Length(png, at);
        var declared = new byte[8];
        BinaryPrimitives.WriteInt32BigEndian(declared, frames);
        List<byte> animated = [.. png[..at], .. TestArtwork.PngChunk("acTL", declared), .. Frame(png, 0), .. png[at..end]];
        for (var frame = 1; frame < frames; frame++)
        {
            animated.AddRange(Frame(png, 2 * frame - 1));
            animated.AddRange(TestArtwork.PngChunk("fdAT", [.. Number(2 * frame), .. png[(at + 8)..(end - 4)]]));
        }

        return [.. animated, .. png[end..]];
    }

    /// <summary>The control chunk of a frame as large as the picture, shown for a tenth of a second.</summary>
    private static byte[] Frame(byte[] png, int sequence) =>
        TestArtwork.PngChunk("fcTL", [.. Number(sequence), .. png[16..24], .. new byte[8], 0, 1, 0, 10, 0, 0]);

    /// <summary>A whole chunk's length: its size, its name, its data and its checksum.</summary>
    private static int Length(byte[] png, int at) => 12 + BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(at));

    private static byte[] Number(int value)
    {
        var bytes = new byte[4];
        BinaryPrimitives.WriteInt32BigEndian(bytes, value);
        return bytes;
    }
}
