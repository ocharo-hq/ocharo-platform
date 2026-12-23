using Microsoft.Extensions.Options;
using OcharoCatalogue.Application.Catalogue.Settings.Models;
using OcharoCatalogue.Application.Catalogue.Settings.Queries;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Options;
using OcharoCatalogue.Infrastructure.Catalogue.Settings.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Settings.QueryHandlers;

/// <summary>Handles <see cref="SettingsGetQuery"/>.</summary>
public sealed class SettingsGetQueryHandler(CatalogueSettingsService settings, IOptions<CatalogueOptions> options)
    : IQueryHandler<SettingsGetQuery, AppResult<CatalogueSettingsDetail>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<CatalogueSettingsDetail>> HandleAsync(
        SettingsGetQuery request,
        CancellationToken ct)
    {
        var (value, revision, savedBy) = await settings.GetWithRevisionAsync(ct);
        return AppResult<CatalogueSettingsDetail>.Ok(new CatalogueSettingsDetail(
            value,
            revision,
            savedBy,
            options.Value.SourceRoot));
    }
}
