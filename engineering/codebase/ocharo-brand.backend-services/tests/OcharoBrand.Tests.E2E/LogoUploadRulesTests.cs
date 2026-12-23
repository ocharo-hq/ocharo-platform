using System.Buffers.Binary;
using System.IO.Compression;
using System.Net;

namespace OcharoBrand.Tests.E2E;

/// <summary>B10, B11: a refused upload stores nothing, and only a complete image of a sane size passes.</summary>
public sealed class LogoUploadRulesTests : IAsyncLifetime
{
    private readonly SeededBrand brand = new();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await brand.DisposeAsync();

    [Fact]
    public async Task Upload_ShouldAnswer400AndStoreNothing_WhenTheNoteIsTooLong()
    {
        using var owner = await brand.OwnerAsync();
        var bytes = TestArtwork.Png(205);

        using var refused = await SeededBrand.UploadAsync(owner, "on-light", bytes, new string('n', 501));
        using var stored = await owner.GetAsync($"/api/brand/media/{TestArtwork.Sha(bytes)}");
        using var accepted = await SeededBrand.UploadAsync(owner, "on-light", bytes, new string('n', 500));

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        stored.StatusCode.Should().Be(HttpStatusCode.NotFound);
        accepted.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Upload_ShouldAnswer400_WhenBytesOnlyStartLikeAPng()
    {
        using var owner = await brand.OwnerAsync();
        byte[] bytes = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, .. Enumerable.Repeat((byte)7, 4000)];

        using var refused = await SeededBrand.UploadAsync(owner, "on-light", bytes);
        using var stored = await owner.GetAsync($"/api/brand/media/{TestArtwork.Sha(bytes)}");

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        stored.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Upload_ShouldAnswer400_WhenASmallFileDeclaresHugeDimensions()
    {
        using var owner = await brand.OwnerAsync();
        var bytes = BlankPng(20_000, 20_000);

        using var refused = await SeededBrand.UploadAsync(owner, "on-light", bytes);
        using var stored = await owner.GetAsync($"/api/brand/media/{TestArtwork.Sha(bytes)}");

        bytes.Length.Should().BeLessThan(1024 * 1024);
        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        stored.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    /// <summary>A valid black 1-bit PNG of any size, a few dozen kilobytes however large the picture.</summary>
    private static byte[] BlankPng(int width, int height)
    {
        using var pixels = new MemoryStream();
        using (var deflate = new ZLibStream(pixels, CompressionLevel.SmallestSize, leaveOpen: true))
        {
            var row = new byte[1 + (width + 7) / 8];
            for (var y = 0; y < height; y++) deflate.Write(row);
        }

        var header = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(header, width);
        BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(4), height);
        header[8] = 1;
        return [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, .. Chunk("IHDR", header), .. Chunk("IDAT", pixels.ToArray()), .. Chunk("IEND", [])];
    }

    private static byte[] Chunk(string type, byte[] data)
    {
        var chunk = new byte[12 + data.Length];
        BinaryPrimitives.WriteInt32BigEndian(chunk, data.Length);
        System.Text.Encoding.ASCII.GetBytes(type, chunk.AsSpan(4));
        data.CopyTo(chunk, 8);
        BinaryPrimitives.WriteUInt32BigEndian(chunk.AsSpan(8 + data.Length), Crc(chunk.AsSpan(4, 4 + data.Length)));
        return chunk;
    }

    private static uint Crc(ReadOnlySpan<byte> bytes)
    {
        var crc = uint.MaxValue;
        foreach (var value in bytes)
        {
            crc ^= value;
            for (var bit = 0; bit < 8; bit++) crc = (crc & 1) == 0 ? crc >> 1 : (crc >> 1) ^ 0xEDB88320;
        }

        return ~crc;
    }
}
