using BrandWorkspace.Application.Status.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Application.Status.Queries;

/// <summary>Reads the workspace state once the foundation store is ready.</summary>
public sealed record GetSystemStatusQuery(string Version) : IQuery<AppResult<BrandWorkspaceStatus>>;
