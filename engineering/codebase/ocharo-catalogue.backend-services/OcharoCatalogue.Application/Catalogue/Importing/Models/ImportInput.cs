namespace OcharoCatalogue.Application.Catalogue.Importing.Models;

/// <summary>Represents an import request; the folder is always the one this host is configured with.</summary>
/// <param name="UpdateExisting">Whether products already stored take the record's current fields.</param>
/// <param name="IncludeReferenceImages">Whether the records' reference images come too.</param>
public sealed record ImportInput(bool UpdateExisting = false, bool IncludeReferenceImages = false);
