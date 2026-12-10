using WoW.Two.Sdk.Beta.Be.Events.Intake;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get intake freshness for the current organization.</summary>
public sealed record GetIntakeFreshnessQuery(string Catalog)
    : IQuery<AppResult<IntakeFreshnessModel>>;
