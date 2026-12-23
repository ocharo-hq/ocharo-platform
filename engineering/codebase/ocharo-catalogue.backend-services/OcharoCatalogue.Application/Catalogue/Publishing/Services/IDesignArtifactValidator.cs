using OcharoCatalogue.Application.Catalogue.Publishing.Models;

namespace OcharoCatalogue.Application.Catalogue.Publishing.Services;

/// <summary>Defines the checks a rendered artifact passes before a release keeps it.</summary>
public interface IDesignArtifactValidator
{
    /// <summary>Checks that a file is a complete PDF with the expected pages; fails as invalid input.</summary>
    /// <param name="content">The uploaded PDF, seekable.</param>
    /// <param name="expectedPages">The page sizes the saved design declares.</param>
    void ValidatePdf(Stream content, IReadOnlyList<CataloguePdfPageSize> expectedPages);

    /// <summary>Checks that a file is one decodable PNG of <paramref name="ratio"/>; fails as invalid input.</summary>
    /// <param name="content">The uploaded PNG, seekable.</param>
    /// <param name="ratio">The width-to-height ratio the saved page declares.</param>
    void ValidatePng(Stream content, double ratio);
}
