using BrandWorkspace.Domain.Foundation.Models;

namespace BrandWorkspace.Application.Status.Models;

/// <summary>Describes the current foundation store, worker and executable build.</summary>
public sealed record BrandWorkspaceStatus(string Service, string Stage, string Persistence, WorkerSnapshot Worker, string Version);
