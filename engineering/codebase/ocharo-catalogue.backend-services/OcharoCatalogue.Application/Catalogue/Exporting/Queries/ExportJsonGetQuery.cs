using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Exporting.Queries;

/// <summary>Represents a query to get the full JSON backup of the catalogue; the reader disposes it.</summary>
public sealed record ExportJsonGetQuery : IQuery<AppResult<Stream>>;
