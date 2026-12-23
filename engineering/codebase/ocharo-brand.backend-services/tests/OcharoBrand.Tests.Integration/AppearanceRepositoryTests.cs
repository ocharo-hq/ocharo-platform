using Microsoft.Extensions.DependencyInjection;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Domain.Brand.Enums;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Tests.Integration;

/// <summary>B4, O6: PostgreSQL refuses overlaps and stale revisions; upcoming reads skip finished rows.</summary>
public sealed class AppearanceRepositoryTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Start = new(2027, 3, 20, 0, 0, 0, TimeSpan.Zero);

    private readonly BrandHost host = BrandHost.Create(new Dictionary<string, string?>());

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await host.DisposeAsync();

    [Fact]
    public async Task CreateAsync_ShouldLetOneWin_WhenOverlappingRowsArriveAtOnce()
    {
        using var boot = BrandTestIdentity.Anonymous(host.Factory);

        var saves = await Task.WhenAll(Enumerable.Range(0, 8).Select(index =>
            Task.Run(() => Repository().CreateAsync(Row($"event-{index}", Start.AddHours(index), Start.AddDays(2)), default))));

        saves.Count(save => save.IsSuccess).Should().Be(1);
        saves.OfType<Result<AppearanceEntity>.Failure>().Should().HaveCount(7).And.AllSatisfy(save => save.Error.Type.Should().Be(AppErrorType.Conflict));
        (await Repository().GetAllAsync(default)).Should().ContainSingle();
    }

    [Fact]
    public async Task CreateAsync_ShouldAcceptTheRow_WhenItOnlyTouchesOrTheOtherIsCancelled()
    {
        using var boot = BrandTestIdentity.Anonymous(host.Factory);
        await Repository().CreateAsync(Row("first", Start, Start.AddDays(2)), default);
        await Repository().CreateAsync(Row("cancelled", Start, Start.AddDays(9)) with { Status = AppearanceStatus.Cancelled }, default);

        var next = await Repository().CreateAsync(Row("next", Start.AddDays(2), Start.AddDays(4)), default);

        next.IsSuccess.Should().BeTrue();
    }

    [Fact]
    public async Task UpdateAsync_ShouldWriteNothing_WhenTheRevisionIsStale()
    {
        using var boot = BrandTestIdentity.Anonymous(host.Factory);
        await Repository().CreateAsync(Row("event", Start, Start.AddDays(2)), default);
        var updated = await Repository().UpdateAsync(Row("event", Start, Start.AddDays(3)) with { Revision = 2 }, 1, default);

        var stale = await Repository().UpdateAsync(Row("event", Start, Start.AddDays(4)) with { Revision = 2 }, 1, default);

        updated.IsSuccess.Should().BeTrue();
        stale.Should().BeOfType<Result<AppearanceEntity>.Failure>().Which.Error.Message.Should().Contain("revision 2");
        (await Repository().GetByIdAsync("event", default))!.EndsAt.Should().Be(Start.AddDays(3));
    }

    [Fact]
    public async Task GetUpcomingAsync_ShouldLeaveOutEndedAndCancelledRows()
    {
        using var boot = BrandTestIdentity.Anonymous(host.Factory);
        await Repository().CreateAsync(Row("ended", Start, Start.AddDays(1)), default);
        await Repository().CreateAsync(Row("running", Start.AddDays(1), Start.AddDays(3)), default);
        await Repository().CreateAsync(Row("cancelled", Start.AddDays(3), Start.AddDays(4)) with { Status = AppearanceStatus.Cancelled }, default);
        await Repository().CreateAsync(Row("later", Start.AddDays(5), Start.AddDays(6)), default);

        var upcoming = await Repository().GetUpcomingAsync(Start.AddDays(2), default);

        upcoming.Select(row => row.Id).Should().Equal("running", "later");
    }

    private static AppearanceEntity Row(string id, DateTimeOffset startsAt, DateTimeOffset endsAt) =>
        new() { Id = id, Revision = 1, StartsAt = startsAt, EndsAt = endsAt, Status = AppearanceStatus.Scheduled, Json = "{}" };

    private IAppearanceRepository Repository() =>
        host.Factory.Services.CreateScope().ServiceProvider.GetRequiredService<IAppearanceRepository>();
}
