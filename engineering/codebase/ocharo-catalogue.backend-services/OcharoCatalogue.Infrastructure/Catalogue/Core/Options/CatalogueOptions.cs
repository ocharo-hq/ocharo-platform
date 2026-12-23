namespace OcharoCatalogue.Infrastructure.Catalogue.Core.Options;

/// <summary>Holds the catalogue host options (section <c>Catalogue</c>).</summary>
public sealed class CatalogueOptions
{
    /// <summary>Holds the configuration section the options bind from.</summary>
    public const string Section = "Catalogue";

    /// <summary>Gets or sets the blob data folder, required; a relative path starts at the content root.</summary>
    public string DataRoot { get; set; } = "App_Data";

    /// <summary>Gets or sets the products folder imports only read, one <c>{id}/och-{id}.json</c> each.</summary>
    public string? SourceRoot { get; set; }

    /// <summary>Gets or sets whether a boot over an empty catalogue imports the source folder.</summary>
    public bool SeedOnEmpty { get; set; } = true;

    /// <summary>Gets or sets the largest accepted image in bytes, above zero.</summary>
    public long MaximumImageBytes { get; set; } = 30 * 1024 * 1024;

    /// <summary>Gets or sets the longest side of a web preview in pixels, above zero.</summary>
    public int PreviewSize { get; set; } = 900;

    /// <summary>Gets or sets the extra HTTPS origins that may write, such as <c>https://localhost:8282</c>.</summary>
    public string[] TrustedOrigins { get; set; } = [];
}
