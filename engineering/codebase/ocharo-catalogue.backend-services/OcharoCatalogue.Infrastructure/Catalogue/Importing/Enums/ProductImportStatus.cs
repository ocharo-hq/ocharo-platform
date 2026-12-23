namespace OcharoCatalogue.Infrastructure.Catalogue.Importing.Enums;

/// <summary>Lists how an import left the product of one workspace record.</summary>
public enum ProductImportStatus
{
    /// <summary>The product is stored already, and nothing asked to update it.</summary>
    Unchanged,

    /// <summary>The product is new.</summary>
    Created,

    /// <summary>The product took the record's current fields.</summary>
    Updated,
}
