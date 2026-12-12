using WoD.Sdk.Beta.Be.Events.Intake;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get intake freshness for the current organization.</summary>
public sealed record GetIntakeFreshnessQuery(string Catalog)
    : IQuery<AppResult<IntakeFreshnessModel>>;
