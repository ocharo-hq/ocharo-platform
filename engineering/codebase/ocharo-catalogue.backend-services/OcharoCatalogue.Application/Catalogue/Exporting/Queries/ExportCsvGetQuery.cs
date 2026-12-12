using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Exporting.Queries;

/// <summary>Represents a query to get the CSV price sheet.</summary>
public sealed record ExportCsvGetQuery : IQuery<AppResult<byte[]>>;
