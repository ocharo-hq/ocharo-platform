using BrandWorkspace.Application.RuntimeConfig.Models;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Application.RuntimeConfig.Queries;

/// <summary>Reads the configured public addresses served to the web app.</summary>
public sealed record GetRuntimeConfigQuery : IQuery<AppResult<PublicRuntimeConfig>>;
