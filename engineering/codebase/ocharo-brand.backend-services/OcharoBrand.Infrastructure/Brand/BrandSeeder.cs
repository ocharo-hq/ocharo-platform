using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Enums;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand;

/// <summary>Seeds an empty brand from its recorded decisions and approved logos, then publishes release 1.</summary>
/// <remarks>A refused step stops the boot, and a folder without a publishable logo stores nothing.</remarks>
public sealed partial class BrandSeeder(IDraftRepository drafts, ISender sender, IOptions<BrandOptions> options, TimeProvider time,
    ILogger<BrandSeeder> logger)
{
    private static readonly (string Slot, string File, LogoStatus Status, string Note)[] Logos =
    [
        (LogoSlots.Master, "och-logo-approved-ivory-v1.png", LogoStatus.Approved, "Approved tilted-needle master, preserved from the selected output (2026-09-10)."),
        (LogoSlots.OnLight, "och-logo-black-transparent-v1.png", LogoStatus.Draft, "Black lettering for light surfaces; raster export draft with slight contour differences from the master."),
        (LogoSlots.OnDark, "och-logo-white-transparent-v1.png", LogoStatus.Draft, "White lettering for dark surfaces; raster export draft with slight contour differences from the master."),
    ];

    public static BrandIdentity DefaultIdentity() => new()
    {
        Name = "Ocharo",
        SpellingRule = "Write Ocharo (capital O, lowercase charo) in every language and script; never OCHARO or a Cyrillic transliteration. Account handles keep their exact spelling.",
        Descriptor = new LocalizedText("Zamonaviy milliy liboslar", "Современная узбекская мода", "Contemporary Uzbek fashion"),
        Tagline = new LocalizedText(null, null, null),
        Location = new LocalizedText("Toshkent", "Ташкент, Узбекистан", "Tashkent, Uzbekistan"),
        Palette =
        [
            new BrandColor("ink", "Charcoal ink", "#20211e", "text"),
            new BrandColor("paper", "Warm ivory", "#f8f7f3", "background"),
            new BrandColor("accent", "Vermilion", "#dd492f", "accent"),
            new BrandColor("muted", "Stone", "#646760", "muted"),
            new BrandColor("line", "Hairline", "#deded6", "border"),
        ],
        Typography = new BrandTypography("Georgia", "Arial", "Cards: Georgia 14 pt for the name, Arial for supporting text."),
        Links =
        [
            new BrandLink("instagram", "Instagram", "ocharostile", "https://www.instagram.com/ocharostile/"),
            new BrandLink("telegram", "Telegram", "Ocharo_Style", "https://t.me/Ocharo_Style"),
        ],
    };

    public async Task SeedIfEmptyAsync(CancellationToken ct)
    {
        if (await drafts.GetAsync(ct) is not null) return;
        var current = new Dictionary<string, string>();
        if (options.Value.SeedLogoRoot is { } root && Directory.Exists(root))
        {
            RequirePublishable(root);
            foreach (var (slot, file, status, note) in Logos)
            {
                var path = Path.Combine(root, file);
                if (!File.Exists(path)) { LogFileMissing(logger, file); continue; }
                var uploaded = await sender.SendAsync(new LogoUploadCommand
                {
                    Slot = slot, Bytes = await File.ReadAllBytesAsync(path, ct), FileName = file, Note = note, SourcePath = path, Status = status,
                }, ct);
                current[slot] = Required(uploaded).Id;
            }
        }

        var draft = new BrandDraft { Identity = DefaultIdentity(), CurrentLogos = current };
        (await drafts.SaveAsync(draft.ToEntity(1, time.GetUtcNow(), actor: null), 0, "Seeded from the Ocharo brand guidelines and approved logo files", ct)).ValueOrThrow();
        if (current.Count > 0)
            Required(await sender.SendAsync(new ReleasePublishCommand
            {
                ExpectedRevision = 1, Note = "Imported from Maftuna's brand guidelines and logo files (exports are raster drafts).",
            }, ct));
        LogSeeded(logger, current.Count);
    }

    /// <summary>Refuses a folder whose logos cannot fill a release; one with no logo seeds a bare draft.</summary>
    private static void RequirePublishable(string root)
    {
        var present = Logos.Where(logo => File.Exists(Path.Combine(root, logo.File))).ToList();
        if (present.Count == 0 || present.Any(logo => logo.Slot is LogoSlots.Master or LogoSlots.OnLight)) return;
        var needed = Logos.Where(logo => logo.Slot is LogoSlots.Master or LogoSlots.OnLight).Select(logo => logo.File);
        throw new InvalidOperationException($"{BrandOptions.Section}:{nameof(BrandOptions.SeedLogoRoot)} needs {string.Join(" or ", needed)} to publish the first release.");
    }

    /// <summary>A seed step's value; its refusal stops the boot.</summary>
    private static T Required<T>(AppResult<T> result) where T : notnull
    {
        return result.Match(success => success.Data, failure => throw failure.Error.ToException());
    }

    [LoggerMessage(EventId = 8276, Level = LogLevel.Warning, Message = "Seed logo {File} not found")]
    private static partial void LogFileMissing(ILogger logger, string file);

    [LoggerMessage(EventId = 8277, Level = LogLevel.Information, Message = "Seeded brand with {Logos} logo files")]
    private static partial void LogSeeded(ILogger logger, int logos);
}
