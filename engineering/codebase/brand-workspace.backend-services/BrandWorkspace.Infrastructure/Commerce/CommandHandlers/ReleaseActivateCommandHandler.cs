using BrandWorkspace.Application.Commerce.Commands;
using BrandWorkspace.Application.Commerce.Repositories;
using BrandWorkspace.Application.Foundation.Errors;
using BrandWorkspace.Domain.Commerce.Models;
using BrandWorkspace.Infrastructure.Foundation.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Commerce.CommandHandlers;

/// <summary>Handles <see cref="ReleaseActivateCommand"/>.</summary>
public sealed class ReleaseActivateCommandHandler(ICommerceRepository repository)
    : ICommandHandler<ReleaseActivateCommand, AppResult<CommerceReleaseSummary>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<CommerceReleaseSummary>> HandleAsync(
        ReleaseActivateCommand request,
        CancellationToken cancellationToken)
    {
        if (!request.Access.CanApprove)
            return AppResult<CommerceReleaseSummary>.Fail(DeskErrors.Forbidden("Owner approval is required."));
        Result<CommerceReleaseSummary> release = await repository.ActivateAsync(
            request.Access.OrganizationId,
            request.Access.UserId,
            request.BrandId,
            request.ReleaseId,
            cancellationToken);
        return release.ToAppResult();
    }
}
