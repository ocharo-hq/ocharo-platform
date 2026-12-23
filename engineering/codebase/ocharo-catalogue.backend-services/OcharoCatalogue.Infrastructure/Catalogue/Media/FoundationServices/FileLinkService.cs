using OcharoCatalogue.Infrastructure.Catalogue.Media.Repositories;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Stores;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Files.Urls;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.FoundationServices;

/// <summary>Provides the signed links to files kept in WoD Files, reusing one issued a moment ago.</summary>
public sealed class FileLinkService(
    IFileUrlsBroker urls,
    FileLinkRepository links,
    TimeProvider timeProvider)
{
    /// <summary>Links a file kept in Files; a refusal by Files fails the request.</summary>
    /// <param name="id">The file.</param>
    /// <param name="spec">The link's lifetime, width and disposition.</param>
    /// <param name="ct">The token that cancels the call.</param>
    public async Task<Uri> LinkAsync(
        FileId id,
        UrlSpec spec,
        CancellationToken ct)
    {
        var now = timeProvider.GetUtcNow();
        var known = links.Find(
            id,
            spec,
            now);
        if (known is not null)
        {
            return known;
        }

        var link = FilesMediaStore.Unwrap(await urls.IssueAsync(
            id,
            spec,
            ct));
        links.Save(
            id,
            spec,
            link,
            now);
        return link.Url;
    }
}
