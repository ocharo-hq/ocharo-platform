using Microsoft.Extensions.DependencyInjection;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Domain.Brand.Enums;

namespace OcharoBrand.Tests.Integration;

/// <summary>The repositories over PostgreSQL: concurrent writes never fail and an instant keeps its moment.</summary>
public sealed class BrandRepositoryTests : IAsyncLifetime
{
    private readonly BrandHost host = BrandHost.Create(new Dictionary<string, string?>());

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await host.DisposeAsync();

    [Fact]
    public async Task DraftSaveAsync_ShouldLetOneConcurrentSaveWin_AndAnswerTheOthersWithAConflict()
    {
        using var boot = BrandTestIdentity.Anonymous(host.Factory);
        var current = await Repository<IDraftRepository>().GetAsync(default);

        var saves = await Task.WhenAll(Enumerable.Range(0, 8).Select(index => Task.Run(() => Repository<IDraftRepository>().SaveAsync(
            new DraftEntity { Id = current!.Id, Revision = current.Revision + 1, UpdatedAt = DateTimeOffset.UtcNow, Json = current.Json },
            current.Revision, $"Concurrent save {index}", default))));

        saves.Count(save => save.IsSuccess).Should().Be(1);
        (await Repository<IDraftRepository>().GetAsync(default))!.Revision.Should().Be(current!.Revision + 1);
        (await Repository<IDraftRepository>().GetRevisionPageAsync(null, 50, default)).Should().ContainSingle(revision => revision.Revision == current.Revision + 1);
    }

    [Fact]
    public async Task ConsumerUpsertAsync_ShouldKeepOneRowPerApp_WhenFirstReadsRace()
    {
        using var boot = BrandTestIdentity.Anonymous(host.Factory);

        await Task.WhenAll(Enumerable.Range(0, 8).Select(index => Task.Run(() => Repository<IConsumerRepository>().UpsertAsync(
            new ConsumerEntity { App = "catalogue", LastSeenAt = DateTimeOffset.UtcNow, LastRelease = index, LastPath = "/api/public/brand" }, default))));

        (await Repository<IConsumerRepository>().GetAllAsync(default)).Should().ContainSingle(consumer => consumer.App == "catalogue");
    }

    [Fact]
    public async Task AppearanceCreateAsync_ShouldKeepTheInstant_WhenGivenAnotherOffset()
    {
        using var boot = BrandTestIdentity.Anonymous(host.Factory);
        var starts = new DateTimeOffset(2027, 3, 21, 0, 0, 0, TimeSpan.FromHours(5));

        await Repository<IAppearanceRepository>().CreateAsync(new AppearanceEntity
        {
            Id = "navruz", Revision = 1, StartsAt = starts, EndsAt = starts.AddDays(2), Status = AppearanceStatus.Scheduled, Json = "{}",
        }, default);
        var stored = await Repository<IAppearanceRepository>().GetByIdAsync("navruz", default);

        stored!.StartsAt.Should().Be(starts);
        stored.StartsAt.Offset.Should().Be(TimeSpan.Zero);
    }

    /// <summary>A repository over its own scope and context, as one request sees it.</summary>
    private T Repository<T>() where T : notnull =>
        host.Factory.Services.CreateScope().ServiceProvider.GetRequiredService<T>();
}
