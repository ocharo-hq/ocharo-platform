using BrandWorkspace.Application.Sourcing.Commands;
using BrandWorkspace.Infrastructure.Foundation.Extensions;
using BrandWorkspace.Infrastructure.Sourcing.Services;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Sourcing.CommandHandlers;

/// <summary>Handles <see cref="SourcingMediaAssignCommand"/>.</summary>
public sealed class SourcingMediaAssignCommandHandler(SourcingService service)
    : ICommandHandler<SourcingMediaAssignCommand, AppResult<int>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<int>> HandleAsync(
        SourcingMediaAssignCommand request,
        CancellationToken cancellationToken)
    {
        Result<int> assigned = await service.AssignMediaAsync(
            request.Access,
            request.MediaIds,
            request.SupplierId,
            cancellationToken);
        return assigned.ToAppResult();
    }
}
