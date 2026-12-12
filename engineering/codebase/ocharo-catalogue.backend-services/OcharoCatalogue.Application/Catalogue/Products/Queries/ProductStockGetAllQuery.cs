using OcharoCatalogue.Application.Catalogue.Products.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Products.Queries;

/// <summary>Represents a query to get the stock sheet: every product's sizes, pieces and availability.</summary>
public sealed record ProductStockGetAllQuery : IQuery<AppResult<IReadOnlyList<StockRow>>>;
