using OcharoCatalogue.Application.Catalogue.Publishing.Models;

namespace OcharoCatalogue.Api.Catalogue.Publishing.Extensions;

/// <summary>Extends a form's uploaded files with handing them over as release artifacts.</summary>
public static class FormFileCollectionExtensions
{
    /// <summary>Maps every uploaded file, whatever its form field, in upload order; none is read yet.</summary>
    /// <param name="files">The form's files.</param>
    public static IReadOnlyList<ReleaseUpload> ToReleaseUploads(this IFormFileCollection files)
    {
        return files
            .Select(file => new ReleaseUpload(
                file.FileName,
                file.Length,
                file.OpenReadStream))
            .ToArray();
    }
}
