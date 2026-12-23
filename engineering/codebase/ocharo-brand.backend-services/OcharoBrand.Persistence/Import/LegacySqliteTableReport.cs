namespace OcharoBrand.Persistence.Import;

/// <summary>One table's row count and digests: SQLite's and PostgreSQL's match once it is imported.</summary>
public sealed record LegacySqliteTableReport
{
    public required string Name { get; init; }

    public int Rows { get; init; }

    public int Copied { get; init; }

    public int Diverged { get; init; }

    /// <summary>SHA-256 over every SQLite row's canonical content, in key order.</summary>
    public required string Sha256 { get; init; }

    /// <summary>The same digest over the PostgreSQL rows of the same keys; null on a dry run.</summary>
    public string? PostgresSha256 { get; init; }
}
