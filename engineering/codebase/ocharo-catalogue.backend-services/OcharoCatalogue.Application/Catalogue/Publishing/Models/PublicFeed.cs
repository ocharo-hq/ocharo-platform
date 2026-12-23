namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents the public feed of one language with what tells it from the feed of another release.</summary>
/// <param name="Version">The release behind it; another one once that release is withdrawn.</param>
/// <param name="Catalogue">The feed.</param>
public sealed record PublicFeed(string Version, PublicCatalogue Catalogue);
