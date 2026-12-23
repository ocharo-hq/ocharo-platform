using OcharoTrends.Application.SystemStatus.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Application.SystemStatus.Queries;

/// <summary>Represents a query to read the public liveness information for this service.</summary>
public sealed record GetSystemStatusQuery(string Version) : IQuery<AppResult<ServiceStatus>>;
