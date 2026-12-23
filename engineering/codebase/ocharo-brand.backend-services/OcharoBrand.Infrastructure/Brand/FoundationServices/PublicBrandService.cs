using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Infrastructure.Brand.Caching;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Infrastructure.Brand.FoundationServices;

/// <summary>Provides what every Ocharo app reads: the latest release with the active appearance applied.</summary>
/// <remarks>The latest kit is cached in <see cref="PublicKitCache"/>; this replica's writes clear it.</remarks>
public sealed class PublicBrandService(
    IReleaseRepository releases,
    IAppearanceRepository appearances,
    ILogoVersionRepository logoVersions,
    IMediaBlobRepository media,
    PublicKitCache cache,
    TimeProvider time)
{
    /// <summary>The longest another replica may serve a kit from before a publish.</summary>
    private static readonly TimeSpan SnapshotLifetime = TimeSpan.FromSeconds(30);

    /// <summary>The slots a slot without its own file borrows from, in order, so more apps get an image.</summary>
    private static readonly Dictionary<string, string[]> Fallbacks = new(StringComparer.Ordinal)
    {
        [LogoSlots.OnLight] = [LogoSlots.Master],
        [LogoSlots.Social] = [LogoSlots.Master],
        [LogoSlots.Favicon] = [LogoSlots.Avatar, LogoSlots.OnLight],
    };

    /// <summary>The latest kit right now; none before the first publish.</summary>
    public Task<PublicKitSnapshot?> GetSnapshotAsync(CancellationToken ct)
    {
        return cache.GetAsync(LoadAsync, ct);
    }

    /// <summary>The kit of the latest release with today's appearance, or of the pinned <paramref name="version"/>.</summary>
    public async Task<Result<PublicBrand>> BuildAsync(string locale, int? version, CancellationToken ct)
    {
        if (version is null)
            return await GetSnapshotAsync(ct) is { } latest
                ? Result<PublicBrand>.Ok(ToBrand(latest.Release, latest.Palette, latest.Logos, latest.Appearance, locale))
                : Result<PublicBrand>.Fail(BrandErrors.NotFound("Published brand"));

        // Pinned releases are exact snapshots; only "latest" carries today's appearance.
        if (await releases.GetByVersionAsync(version.Value, ct) is not { } entity)
            return Result<PublicBrand>.Fail(BrandErrors.NotFound("Release"));
        var release = entity.ToRelease();
        var resolved = Resolve(release, overrides: new Dictionary<string, LogoVersion>());
        var logos = WithFileIds(resolved, await GetImagesAsync(resolved, ct));
        return Result<PublicBrand>.Ok(ToBrand(release, release.Identity.Palette, logos, appearance: null, locale));
    }

    /// <summary>Tells whether an image is public: a release or a started appearance has shown it.</summary>
    /// <remarks>A public image stays public, since apps keep its address; a hash alone is no secret.</remarks>
    public async Task<bool> IsDisclosedAsync(string sha256, CancellationToken ct)
    {
        if (!MediaBytes.IsSha256(sha256)) return false;
        if ((await GetSnapshotAsync(ct))?.Logos.Values.Any(logo => logo.Version.Sha256 == sha256) == true) return true;
        return (await media.GetByShaAsync(sha256, ct))?.DisclosedAt is not null;
    }

    /// <summary>Seconds until an appearance starts or ends and changes the kit; caps public cache lifetimes.</summary>
    public async Task<int?> SecondsToNextBoundaryAsync(CancellationToken ct)
    {
        return (await GetSnapshotAsync(ct))?.NextBoundaryAt is { } at ? (int)Math.Ceiling((at - time.GetUtcNow()).TotalSeconds) : null;
    }

    private async Task<PublicKitSnapshot?> LoadAsync(CancellationToken ct)
    {
        var now = time.GetUtcNow();
        if (await releases.GetLatestAsync(ct) is not { } entity) return null;
        var release = entity.ToRelease();
        var upcoming = (await appearances.GetUpcomingAsync(now, ct)).Select(appearance => appearance.ToAppearance()).ToList();
        var active = upcoming.Where(appearance => appearance.IsActive(now)).MaxBy(appearance => appearance.StartsAt);
        var resolved = Resolve(release, await GetOverridesAsync(active, ct));
        var images = await GetImagesAsync(resolved, ct);
        await media.DiscloseRangeAsync(images.Where(image => image.DisclosedAt is null).Select(image => image.Sha256).ToList(), now, ct);

        var boundary = upcoming.SelectMany(appearance => new[] { appearance.StartsAt, appearance.EndsAt })
            .Where(at => at > now).Order().Cast<DateTimeOffset?>().FirstOrDefault();
        var expiry = now + SnapshotLifetime;
        return new PublicKitSnapshot
        {
            Release = release,
            Appearance = active,
            Palette = active?.AccentHex is { } accent
                ? release.Identity.Palette.Select(color => color.Key == "accent" ? color with { Hex = accent } : color).ToList()
                : release.Identity.Palette,
            Logos = WithFileIds(resolved, images),
            NextBoundaryAt = boundary,
            ExpiresAt = boundary < expiry ? boundary.Value : expiry,
        };
    }

    /// <summary>The files the active appearance puts into its slots, by slot.</summary>
    private async Task<IReadOnlyDictionary<string, LogoVersion>> GetOverridesAsync(BrandAppearance? active, CancellationToken ct)
    {
        if (active is null || active.Overrides.Count == 0) return new Dictionary<string, LogoVersion>();
        var versions = (await logoVersions.GetByIdsAsync(active.Overrides.Values.Distinct().ToList(), ct)).ToDictionary(version => version.Id);
        return active.Overrides.Where(chosen => versions.ContainsKey(chosen.Value))
            .ToDictionary(chosen => chosen.Key, chosen => versions[chosen.Value].ToLogoVersion());
    }

    /// <summary>The file each slot shows: own, else fallback; the event's file comes before the release's.</summary>
    private static Dictionary<string, PublicKitLogo> Resolve(BrandRelease release, IReadOnlyDictionary<string, LogoVersion> overrides)
    {
        var logos = new Dictionary<string, PublicKitLogo>(StringComparer.Ordinal);
        foreach (var slot in LogoSlots.All)
        {
            foreach (var source in Fallbacks.GetValueOrDefault(slot, []).Prepend(slot))
            {
                if (overrides.TryGetValue(source, out var chosen)) logos[slot] = new PublicKitLogo(chosen, true, null);
                else if (release.Logos.TryGetValue(source, out var released)) logos[slot] = new PublicKitLogo(released, false, null);
                else continue;
                break;
            }
        }

        return logos;
    }

    private Task<IReadOnlyList<MediaBlobEntity>> GetImagesAsync(Dictionary<string, PublicKitLogo> logos, CancellationToken ct)
    {
        return media.GetByShasAsync(logos.Values.Select(logo => logo.Version.Sha256).Distinct().ToList(), ct);
    }

    private static Dictionary<string, PublicKitLogo> WithFileIds(Dictionary<string, PublicKitLogo> logos, IReadOnlyList<MediaBlobEntity> images)
    {
        var fileIds = images.ToDictionary(image => image.Sha256, image => image.FileId);
        return logos.ToDictionary(slot => slot.Key, slot => slot.Value with { FileId = fileIds.GetValueOrDefault(slot.Value.Version.Sha256) });
    }

    private PublicBrand ToBrand(
        BrandRelease release, IReadOnlyList<BrandColor> palette, IReadOnlyDictionary<string, PublicKitLogo> logos, BrandAppearance? appearance, string locale)
    {
        var identity = release.Identity;
        return new PublicBrand(identity.Name, identity.SpellingRule, release.Version, release.PublishedAt, locale,
            identity.Descriptor.For(locale), identity.Tagline.For(locale), identity.Location.For(locale), identity.Descriptor,
            palette, identity.Typography, identity.Links, logos.ToDictionary(slot => slot.Key, slot => ToLogo(slot.Key, slot.Value)),
            appearance is null ? null : new PublicAppearance(appearance.Id, appearance.Name, appearance.StartsAt, appearance.EndsAt, appearance.AccentHex,
                appearance.LinkLabel, appearance.LinkUrl),
            time.GetUtcNow());
    }

    private static PublicLogo ToLogo(string slot, PublicKitLogo logo)
    {
        var version = logo.Version;
        return new PublicLogo(BrandUrls.Logo(slot), BrandUrls.Media(version.Sha256), version.HasPreview ? BrandUrls.Media(version.Sha256) + "/preview" : null,
            version.ContentType, version.Width, version.Height, version.Sha256, logo.FromAppearance, logo.FileId);
    }
}
