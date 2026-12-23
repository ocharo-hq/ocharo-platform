using OcharoBrand.Domain.Brand.Enums;

namespace OcharoBrand.Infrastructure.Brand.Mappers;

/// <summary>Maps a logo status to and from the word a logo version's document stores.</summary>
/// <remarks>The document type keeps a string, since Desk compiles it and reads it from its own legacy store.</remarks>
public static class LogoStatusMapper
{
    private const string Draft = "draft";
    private const string Approved = "approved";

    /// <summary>Maps a status to its stored word.</summary>
    public static string ToDocument(this LogoStatus status)
    {
        return status == LogoStatus.Approved ? Approved : Draft;
    }

    /// <summary>Maps a stored word to its status.</summary>
    public static LogoStatus ToLogoStatus(string status)
    {
        return status == Approved ? LogoStatus.Approved : LogoStatus.Draft;
    }
}
