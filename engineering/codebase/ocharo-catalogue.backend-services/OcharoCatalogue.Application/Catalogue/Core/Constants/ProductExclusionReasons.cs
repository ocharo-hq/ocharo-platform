namespace OcharoCatalogue.Application.Catalogue.Core.Constants;

/// <summary>Holds why a product is left out of what a catalogue language publishes, the first that applies.</summary>
public static class ProductExclusionReasons
{
    /// <summary>Holds the reason of a product that is a draft or archived.</summary>
    public const string NotActive = "not_active";

    /// <summary>Holds the reason of a product without an approved name in the language.</summary>
    public const string LanguageNotApproved = "language_not_approved";

    /// <summary>Holds the reason of a product without an image to show.</summary>
    public const string NoActiveImage = "no_active_image";

    /// <summary>Holds the reason of a product with an open review question.</summary>
    public const string OpenQuestion = "open_question";
}
