using System.Buffers;
using System.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using OcharoCatalogue.Application.Catalogue.Core.Streams;

namespace OcharoCatalogue.Persistence.Catalogue;

/// <summary>Reads an artifact's bytes from its row a piece at a time.</summary>
/// <remarks>Each piece is one short query, so a slow reader holds neither a connection nor the file.</remarks>
internal sealed class ReleaseAssetStream(
    OcharoCatalogueDbContext db,
    string sha256,
    long length) : StoredByteStream(length)
{
    private const int PieceBytes = 256 * 1024;

    private const string ReadPiece =
        $"""
         SELECT substring(bytes FROM $1 FOR $2)
         FROM {CatalogueDatabaseConstants.Schema}.catalogue_release_assets
         WHERE sha256 = $3
         """;

    private byte[]? piece;
    private long pieceStart;
    private int pieceLength;

    /// <inheritdoc />
    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        if (buffer.IsEmpty || Position >= Length)
        {
            return 0;
        }

        if (Position < pieceStart || Position >= pieceStart + pieceLength)
        {
            await ReadPieceAsync(cancellationToken);
        }

        var offset = (int)(Position - pieceStart);
        var count = Math.Min(buffer.Length, pieceLength - offset);
        piece.AsMemory(offset, count).CopyTo(buffer);
        Position += count;
        return count;
    }

    /// <inheritdoc />
    protected override void Dispose(bool disposing)
    {
        if (disposing && piece is not null)
        {
            ArrayPool<byte>.Shared.Return(piece);
            piece = null;
            pieceLength = 0;
        }

        base.Dispose(disposing);
    }

    private async Task ReadPieceAsync(CancellationToken ct)
    {
        piece ??= ArrayPool<byte>.Shared.Rent(PieceBytes);
        pieceLength = 0;
        pieceStart = Position;
        var wanted = (int)Math.Min(PieceBytes, Length - Position);
        await db.Database.OpenConnectionAsync(ct);
        try
        {
            await using var command = new NpgsqlCommand(
                ReadPiece,
                (NpgsqlConnection)db.Database.GetDbConnection());
            command.Parameters.Add(new NpgsqlParameter<int> { TypedValue = checked((int)Position + 1) });
            command.Parameters.Add(new NpgsqlParameter<int> { TypedValue = wanted });
            command.Parameters.Add(new NpgsqlParameter<string> { TypedValue = sha256 });

            // Read in sequence, so the driver fills the pooled piece instead of an array of its own.
            await using var reader = await command.ExecuteReaderAsync(
                CommandBehavior.SequentialAccess | CommandBehavior.SingleRow,
                ct);
            if (await reader.ReadAsync(ct))
            {
                await using var bytes = await reader.GetStreamAsync(0, ct);
                pieceLength = await bytes.ReadAtLeastAsync(piece.AsMemory(0, wanted), wanted, false, ct);
            }
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }

        if (pieceLength == 0)
        {
            throw new IOException("A release artifact was removed while it was read.");
        }
    }
}
