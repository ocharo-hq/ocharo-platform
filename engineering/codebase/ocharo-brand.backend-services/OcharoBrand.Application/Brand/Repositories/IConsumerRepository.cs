using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Application.Brand.Repositories;

/// <summary>Defines access to the apps that read the public kit.</summary>
public interface IConsumerRepository
{
    /// <summary>Gets every recorded app, by name.</summary>
    Task<IReadOnlyList<ConsumerEntity>> GetAllAsync(CancellationToken ct);

    /// <summary>Upserts an app's latest read.</summary>
    Task UpsertAsync(ConsumerEntity consumer, CancellationToken ct);
}
