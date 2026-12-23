using System.Security.Claims;
using Microsoft.Extensions.Options;
using OcharoCatalogue.Api.Access;
using OcharoCatalogue.Application.Catalogue.Core.Services;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Api.Catalogue.Core.Services;

/// <summary>
/// Provides the request's caller facts from its Identity session and the organization this catalogue belongs to.
/// </summary>
public sealed class HttpCatalogueCaller(
    IHttpContextAccessor accessor,
    IOptions<CatalogueAccessOptions> access) : ICatalogueCaller
{
    /// <inheritdoc />
    public bool IsMember
    {
        get
        {
            return accessor.HttpContext?.User is { } user && CatalogueAccess.IsMember(
                user,
                access.Value.OrganizationId);
        }
    }

    /// <inheritdoc />
    public CataloguePerson? Person
    {
        get
        {
            // Identity's own id for the person; the name is what a colleague reads, never an email or a phone.
            var user = accessor.HttpContext?.User;
            var subject = user?.FindFirstValue("sub") ?? user?.FindFirstValue(ClaimTypes.NameIdentifier);
            var name = user?.FindFirstValue("name") ?? user?.FindFirstValue(ClaimTypes.Name);
            return subject is { Length: > 0 and <= CataloguePerson.MaximumSubjectLength }
                ? new CataloguePerson(subject, ToName(name))
                : null;
        }
    }

    // A claim is text from another system: PostgreSQL refuses a NUL or half a character, and a cut may leave one.
    private static string? ToName(string? claim)
    {
        var name = new string((claim ?? "").Where(character => !char.IsControl(character)).ToArray()).Trim();
        if (name.Length > CataloguePerson.MaximumNameLength)
        {
            var length = CataloguePerson.MaximumNameLength;
            name = name[..(char.IsHighSurrogate(name[length - 1]) ? length - 1 : length)];
        }

        return name.Length == 0 ? null : name;
    }
}
