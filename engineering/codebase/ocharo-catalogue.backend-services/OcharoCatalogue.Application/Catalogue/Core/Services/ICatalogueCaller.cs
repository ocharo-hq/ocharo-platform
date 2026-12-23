using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Application.Catalogue.Core.Services;

/// <summary>Defines what a use case needs to know about who sends the request.</summary>
public interface ICatalogueCaller
{
    /// <summary>Gets whether the caller is a signed-in member of the organization this catalogue belongs to.</summary>
    bool IsMember { get; }

    /// <summary>Gets the person signed in; null when nobody is, as when the host writes on its own.</summary>
    CataloguePerson? Person { get; }
}
