namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents one artifact file uploaded with a preparation; its bytes are read only when asked.</summary>
/// <param name="FileName">The uploaded file's name, such as <c>page-cover.png</c>.</param>
/// <param name="Length">Its size in bytes.</param>
/// <param name="OpenRead">Opens its bytes from the start, seekable; the caller disposes the stream.</param>
public sealed record ReleaseUpload(
    string FileName,
    long Length,
    Func<Stream> OpenRead);
