using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.Models;

/// <summary>Represents what a bulk command decides for one product: a new document, a refusal, or nothing.</summary>
/// <param name="Document">The document to save; null when the product stays as it is.</param>
/// <param name="Summary">The history line of the new document.</param>
/// <param name="Refusal">Why the product stays as it is, as the person reads it.</param>
public sealed record ProductBulkDecision(
    ProductDocument? Document,
    string Summary,
    string? Refusal)
{
    /// <summary>Holds the decision for a product that already is as asked.</summary>
    public static readonly ProductBulkDecision None = new(
        null,
        "",
        null);

    /// <summary>Creates the decision to save a product as <paramref name="document"/>.</summary>
    /// <param name="document">The new document.</param>
    /// <param name="summary">The history line of the new document.</param>
    public static ProductBulkDecision To(ProductDocument document, string summary)
    {
        return new ProductBulkDecision(
            document,
            summary,
            null);
    }

    /// <summary>Creates the decision to leave a product as it is.</summary>
    /// <param name="reason">Why, as the person reads it.</param>
    public static ProductBulkDecision Refused(string reason)
    {
        return new ProductBulkDecision(
            null,
            "",
            reason);
    }
}
