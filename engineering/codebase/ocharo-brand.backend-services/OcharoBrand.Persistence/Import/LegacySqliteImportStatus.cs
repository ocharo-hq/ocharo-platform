namespace OcharoBrand.Persistence.Import;

/// <summary>How an import ended: <c>refused</c> exits 1, every other status 0.</summary>
public enum LegacySqliteImportStatus
{
    Imported,
    Current,
    Planned,
    Refused,
}
