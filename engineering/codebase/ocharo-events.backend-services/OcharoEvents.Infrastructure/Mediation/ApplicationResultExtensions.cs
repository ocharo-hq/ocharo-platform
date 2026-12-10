using WoW.Two.Sdk.Beta.Be.Foundation.Results;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Mediation;

internal static class ApplicationResultExtensions
{
    internal static AppResult<T> ToAppResult<T>(this Result<T> result) where T : notnull
    {
        return result.Match(value => AppResult<T>.Ok(value), error => AppResult<T>.Fail(error));
    }
}
