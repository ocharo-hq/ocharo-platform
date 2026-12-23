using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Services;
using OcharoBrand.Infrastructure.Brand.Caching;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Infrastructure.Brand.FoundationServices;

/// <summary>Provides a public image, asking WoD Files for its link at most once per kept lifetime.</summary>
/// <remarks>The caller has already found the image public; the private API opens the media store itself.</remarks>
public sealed class PublicMediaService(IMediaStore media, PublicMediaLinkCache links)
{
    /// <summary>Opens a public image, or its preview.</summary>
    public async Task<Result<MediaContent>> OpenAsync(string sha256, bool preview, CancellationToken ct)
    {
        if (links.Get(sha256, preview) is { } kept) return Result<MediaContent>.Ok(kept);
        var opened = await media.OpenAsync(sha256, preview, ct);
        if (opened is Result<MediaContent>.Success success) links.Keep(sha256, preview, success.Value);
        return opened;
    }
}
