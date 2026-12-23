using OcharoEvents.Application.SystemStatus.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.SystemStatus.Queries;

/// <summary>Reads the public liveness information for this service.</summary>
/// <param name="Version">The build's version.</param>
public sealed record GetSystemStatusQuery(string Version) : IQuery<AppResult<ServiceStatus>>;
