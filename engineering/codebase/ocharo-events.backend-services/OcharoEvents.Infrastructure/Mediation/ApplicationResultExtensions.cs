using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Mediation;

/// <summary>Extends a <c>Result</c> with its mediator form.</summary>
internal static class ApplicationResultExtensions
{
    /// <summary>Maps a result onto the mediator's result.</summary>
    /// <param name="result">The broker's or service's answer.</param>
    /// <returns>The same value or error.</returns>
    internal static AppResult<T> ToAppResult<T>(this Result<T> result) where T : notnull
    {
        return result.Match(value => AppResult<T>.Ok(value), error => AppResult<T>.Fail(error));
    }
}
