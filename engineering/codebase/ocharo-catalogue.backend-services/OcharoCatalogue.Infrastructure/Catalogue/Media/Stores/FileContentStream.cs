using OcharoCatalogue.Application.Catalogue.Core.Streams;
using WoD.Sdk.Beta.Be.Files.Store;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.Stores;

/// <summary>Reads a file's bytes from WoD Files; a seek asks Files for the bytes from the new position.</summary>
/// <param name="store">The Files store.</param>
/// <param name="id">The file.</param>
/// <param name="opened">The file's bytes, already open from the start.</param>
/// <param name="length">The length of the file.</param>
internal sealed class FileContentStream(
    IFileStoreBroker store,
    FileId id,
    Stream opened,
    long length) : StoredByteStream(length)
{
    private Stream current = opened;
    private long next;

    /// <inheritdoc />
    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        if (buffer.IsEmpty || Position >= Length)
        {
            return 0;
        }

        if (Position != next)
        {
            await current.DisposeAsync();
            var range = new ByteRange(Position, null);
            current = FilesMediaStore.Unwrap(await store.OpenReadAsync(
                id,
                range,
                cancellationToken)).Content;
        }

        var count = await current.ReadAsync(buffer, cancellationToken);
        Position += count;
        next = Position;
        return count;
    }

    /// <inheritdoc />
    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            current.Dispose();
        }

        base.Dispose(disposing);
    }
}
