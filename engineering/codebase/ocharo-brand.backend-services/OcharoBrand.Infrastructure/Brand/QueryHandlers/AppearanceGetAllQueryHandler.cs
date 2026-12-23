using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Queries;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Infrastructure.Brand.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.QueryHandlers;

/// <summary>Handles <see cref="AppearanceGetAllQuery"/>.</summary>
public sealed class AppearanceGetAllQueryHandler(IAppearanceRepository appearances)
    : IQueryHandler<AppearanceGetAllQuery, AppResult<IReadOnlyList<AppearanceModel>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<AppearanceModel>>> HandleAsync(AppearanceGetAllQuery request, CancellationToken ct)
    {
        var models = (await appearances.GetAllAsync(ct)).Select(appearance => appearance.ToModel()).ToList();
        return AppResult<IReadOnlyList<AppearanceModel>>.Ok(models);
    }
}
