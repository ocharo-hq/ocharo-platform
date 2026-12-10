using OcharoCatalogue.Application.SystemStatus.Models;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.SystemStatus.Queries;

/// <summary>Reads the public liveness information for this service.</summary>
public sealed record GetSystemStatusQuery(string Version) : IQuery<AppResult<ServiceStatus>>;
