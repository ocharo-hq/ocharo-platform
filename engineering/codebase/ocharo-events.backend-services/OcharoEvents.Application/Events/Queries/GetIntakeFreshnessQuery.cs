using WoD.Sdk.Beta.Be.Events.Intake;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get intake freshness for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
public sealed record GetIntakeFreshnessQuery(string Catalog)
    : IQuery<AppResult<IntakeFreshnessModel>>;
