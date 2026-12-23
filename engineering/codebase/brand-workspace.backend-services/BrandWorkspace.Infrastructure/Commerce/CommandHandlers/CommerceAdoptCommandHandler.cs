using BrandWorkspace.Application.Commerce.Commands;
using BrandWorkspace.Application.Commerce.Models;
using BrandWorkspace.Application.Commerce.Repositories;
using BrandWorkspace.Application.Foundation.Errors;
using BrandWorkspace.Domain.Commerce.Models;
using BrandWorkspace.Infrastructure.Commerce.Services;
using BrandWorkspace.Infrastructure.Commerce.Settings;
using BrandWorkspace.Infrastructure.Foundation.Extensions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using WoD.Sdk.Beta.Be.Foundation.Configuration;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Commerce.CommandHandlers;

/// <summary>Handles <see cref="CommerceAdoptCommand"/>.</summary>
public sealed class CommerceAdoptCommandHandler(
    ICommerceRepository repository,
    LegacyCommerceReader reader,
    CommerceMediaFiles media,
    IOptionsSnapshot<CommerceAdoptionSettings> adoption,
    IConfiguration configuration,
    IHostEnvironment environment)
    : ICommandHandler<CommerceAdoptCommand, AppResult<CommerceDraft>>
{
    /// <summary>Holds the largest brand image the adoption stores.</summary>
    private const int MaximumImageBytes = 15 * 1024 * 1024;

    /// <inheritdoc />
    public async ValueTask<AppResult<CommerceDraft>> HandleAsync(
        CommerceAdoptCommand request,
        CancellationToken cancellationToken)
    {
        if (!request.Access.CanApprove)
            return AppResult<CommerceDraft>.Fail(DeskErrors.Forbidden("Owner approval is required."));
        var organizationId = request.Access.OrganizationId;
        // Global preserved data may only enter the explicitly bound organization. Check before donor access.
        if (adoption.Value.AdoptingOrganization != organizationId)
        {
            return AppResult<CommerceDraft>.Fail(
                DeskErrors.Forbidden("Preserved source adoption is not enabled for this organization."));
        }
        Result<CommerceDraftLookup> lookup = await repository.GetAsync(
            organizationId,
            request.BrandId,
            cancellationToken);
        if (lookup.IsFailure(out AppError? missing, out var found)) return AppResult<CommerceDraft>.Fail(missing);
        if (found.Draft is not null)
        {
            return AppResult<CommerceDraft>.Fail(
                DeskErrors.Conflict("Adoption is only allowed into an empty brand draft."));
        }
        var root = adoption.Value.SourceRoot;
        if (string.IsNullOrWhiteSpace(root))
        {
            if (!environment.IsLocalRun(configuration))
                return AppResult<CommerceDraft>.Fail(DeskErrors.Invalid("Preserved source storage is not configured."));
            root = Path.GetFullPath(Path.Combine(environment.ContentRootPath, "../.."));
        }
        var imported = await reader.ReadAsync(root, request.Slug, cancellationToken);
        var storing = media.OutlivingCaller(cancellationToken);
        var blobs = await media.StoreAsync(request.BrandId, imported.Blobs, MaximumImageBytes, null, storing);
        Result<CommerceDraft> saved = await repository.SaveAsync(
            organizationId,
            request.Access.UserId,
            request.BrandId,
            0,
            imported.Snapshot,
            blobs,
            true,
            storing,
            preserveImportedPrices: true);
        return saved.ToAppResult();
    }
}
