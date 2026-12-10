namespace OcharoCatalogue.Application.SystemStatus.Models;

/// <summary>Describes the running service's liveness and build.</summary>
public sealed record ServiceStatus(string Service, string Status, string Version);
