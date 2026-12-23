using System.Collections.Concurrent;
using OcharoCatalogue.Application.Catalogue.Media.Enums;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Constants;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.Extensions;

/// <summary>Extends stored files with checking several at once.</summary>
internal static class MediaCheckExtensions
{
    /// <summary>Checks each file, a few at a time; one without a record is missing.</summary>
    /// <remarks>The check runs beside others, so it must not read through the request's database context.</remarks>
    /// <typeparam name="TRecord">The record of where a file is kept.</typeparam>
    /// <param name="records">The files' records by SHA-256.</param>
    /// <param name="check">The check of one recorded file.</param>
    /// <param name="ct">The token that cancels the checks.</param>
    public static async Task<IReadOnlyDictionary<string, MediaCheck>> CheckRangeAsync<TRecord>(
        this IReadOnlyDictionary<string, TRecord?> records,
        Func<TRecord, CancellationToken, Task<MediaCheck>> check,
        CancellationToken ct)
        where TRecord : class
    {
        var checks = new ConcurrentDictionary<string, MediaCheck>(StringComparer.Ordinal);
        var options = new ParallelOptions
        {
            MaxDegreeOfParallelism = MediaLimits.MaximumParallelChecks,
            CancellationToken = ct,
        };
        await Parallel.ForEachAsync(
            records,
            options,
            async (file, token) =>
            {
                checks[file.Key] = file.Value is { } record ? await check(record, token) : MediaCheck.Missing;
            });
        return checks;
    }
}
