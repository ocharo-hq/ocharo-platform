namespace OcharoEvents.Application.SystemStatus.Models;

/// <summary>Describes the running service's liveness and build.</summary>
/// <param name="Service">The service's name.</param>
/// <param name="Status">The liveness word.</param>
/// <param name="Version">The build's version.</param>
public sealed record ServiceStatus(string Service, string Status, string Version);
