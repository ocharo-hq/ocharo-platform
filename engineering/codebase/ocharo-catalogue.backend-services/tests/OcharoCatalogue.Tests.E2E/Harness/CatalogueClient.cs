using Microsoft.Extensions.DependencyInjection;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>Sends catalogue commands and queries through the host's mediator, each in its own scope as a request would;
/// a failure throws <see cref="CatalogueRejection"/>.</summary>
public sealed class CatalogueClient(IServiceProvider services)
{
    public Task<T> SendAsync<T>(IRequest<AppResult<T>> request, CancellationToken ct = default) where T : notnull
    {
        return SendAsync(request, Task.FromResult, ct);
    }

    /// <summary>Sends a request and reads its answer before the scope ends, as a response body is.</summary>
    public async Task<TRead> SendAsync<T, TRead>(IRequest<AppResult<T>> request, Func<T, Task<TRead>> read, CancellationToken ct = default)
        where T : notnull
    {
        await using var scope = services.CreateAsyncScope();
        var result = await scope.ServiceProvider.GetRequiredService<ISender>().SendAsync(request, ct);
        return await read(result.Match(success => success.Data, failure => throw new CatalogueRejection(failure.Error)));
    }
}
