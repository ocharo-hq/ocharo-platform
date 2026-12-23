using System.Text;
using OcharoEvents.Application.Access.Models;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Application.Preferences.Repositories;
using OcharoEvents.Infrastructure.Preferences.Parsers;
using OcharoEvents.Infrastructure.Preferences.Services;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Tests.Unit;

/// <summary>Saving, reading and deleting a person's Events filters, each on that person's own row.</summary>
public sealed class UserEventsFiltersServiceTests
{
    private static readonly Guid Organization = Guid.Parse("11111111-1111-4111-8111-111111111111");
    private static readonly Guid OtherOrganization = Guid.Parse("22222222-2222-4222-8222-222222222222");
    private static readonly DateTimeOffset Now = new(2026, 11, 22, 9, 15, 30, 123, TimeSpan.Zero);

    private readonly MemoryRepository _repository = new();
    private readonly UserEventsFiltersService _service;

    public UserEventsFiltersServiceTests() =>
        _service = new UserEventsFiltersService(_repository, new EventsFiltersParser(), new FixedTime(Now.AddTicks(4567)));

    private static OrganizationAccess Access(string user, Guid? organization = null) =>
        new(organization ?? Organization, user, CanTrack: false);

    private static byte[] Body(string json) => Encoding.UTF8.GetBytes(json);

    [Fact]
    public async Task Save_ShouldStoreTheNormalizedFilters_StampedToTheMillisecond()
    {
        var result = await _service.SaveAsync(
            Access("aziz"), Body("""{ "filters": { "cities": [" Tashkent ", "Tashkent"], "kinds": ["festival"] } }"""), default);

        var saved = ((Result<SavedEventsFiltersModel>.Success)result).Value;
        saved.UpdatedAtUtc.Should().Be(Now);
        saved.Filters.Cities.Should().Equal("Tashkent");
        saved.Filters.Kinds.Should().Equal("festival");
        saved.Filters.Regions.Should().BeEmpty();
        (await _service.GetAsync(Access("aziz"), default)).Should().BeEquivalentTo(saved);
    }

    [Fact]
    public async Task Save_ShouldStoreNothing_WhenTheBodyIsRefused()
    {
        await _service.SaveAsync(Access("aziz"), Body("""{ "filters": { "cities": ["Tashkent"] } }"""), default);

        var result = await _service.SaveAsync(Access("aziz"), Body("""{ "filters": { "cities": [7] } }"""), default);

        ((Result<SavedEventsFiltersModel>.Failure)result).Error.Type.Should().Be(AppErrorType.Validation);
        (await _service.GetAsync(Access("aziz"), default))!.Filters.Cities.Should().Equal("Tashkent");
    }

    [Fact]
    public async Task Save_ShouldReplaceThePreviousSet_WhateverItHeld()
    {
        await _service.SaveAsync(Access("aziz"), Body("""{ "filters": { "cities": ["Tashkent"], "kinds": ["festival"] } }"""), default);

        await _service.SaveAsync(Access("aziz"), Body("""{ "filters": { "sources": ["afisha"] } }"""), default);

        var saved = (await _service.GetAsync(Access("aziz"), default))!;
        saved.Filters.Sources.Should().Equal("afisha");
        saved.Filters.Cities.Should().BeEmpty();
        saved.Filters.Kinds.Should().BeEmpty();
    }

    [Fact]
    public async Task Save_ShouldStoreAnEmptySet_AsGiven()
    {
        await _service.SaveAsync(Access("aziz"), Body("""{ "filters": {} }"""), default);

        (await _service.GetAsync(Access("aziz"), default)).Should().NotBeNull();
    }

    [Fact]
    public async Task Get_ShouldReachOnlyThePersonsOwnRowInTheRoutesOrganization()
    {
        await _service.SaveAsync(Access("aziz"), Body("""{ "filters": { "cities": ["Tashkent"] } }"""), default);

        (await _service.GetAsync(Access("aziz"), default)).Should().NotBeNull();
        (await _service.GetAsync(Access("malika"), default)).Should().BeNull();
        (await _service.GetAsync(Access("aziz", OtherOrganization), default)).Should().BeNull();
    }

    [Fact]
    public async Task Save_ShouldAnswerAConflict_WhenTheExpectedRevisionIsStale()
    {
        await _service.SaveAsync(Access("aziz"), Body("""{ "filters": { "cities": ["Tashkent"] } }"""), default);

        var result = await _service.SaveAsync(
            Access("aziz"), Body("""{ "filters": { "cities": ["Nukus"] }, "expectedRevision": 0 }"""), default);

        ((Result<SavedEventsFiltersModel>.Failure)result).Error.Type.Should().Be(AppErrorType.Conflict);
        (await _service.GetAsync(Access("aziz"), default))!.Filters.Cities.Should().Equal("Tashkent");
    }

    [Fact]
    public async Task Delete_ShouldRemoveOnlyThePersonsOwnRow_AndNotFailWhenNothingIsSaved()
    {
        await _service.SaveAsync(Access("aziz"), Body("""{ "filters": { "cities": ["Tashkent"] } }"""), default);
        await _service.SaveAsync(Access("malika"), Body("""{ "filters": { "cities": ["Bukhara"] } }"""), default);

        await _service.DeleteAsync(Access("aziz"), default);
        await _service.DeleteAsync(Access("aziz"), default);
        await _service.DeleteAsync(Access("nobody"), default);

        (await _service.GetAsync(Access("aziz"), default)).Should().BeNull();
        (await _service.GetAsync(Access("malika"), default))!.Filters.Cities.Should().Equal("Bukhara");
    }

    private sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class MemoryRepository : IUserEventsFiltersRepository
    {
        private readonly Dictionary<(string User, Guid Organization), SavedEventsFiltersModel> _rows = [];

        public Task<SavedEventsFiltersModel?> GetAsync(string userId, Guid organizationId, CancellationToken token) =>
            Task.FromResult(_rows.GetValueOrDefault((userId, organizationId)));

        public Task<long?> SaveAsync(
            string userId, Guid organizationId, SavedEventsFiltersModel saved, long? expectedRevision, CancellationToken token)
        {
            var current = _rows.GetValueOrDefault((userId, organizationId))?.Revision ?? 0;
            if (expectedRevision is { } expected && expected != current)
                return Task.FromResult<long?>(null);
            _rows[(userId, organizationId)] = saved with { Revision = current + 1 };
            return Task.FromResult<long?>(current + 1);
        }

        public Task DeleteAsync(string userId, Guid organizationId, CancellationToken token)
        {
            _rows.Remove((userId, organizationId));
            return Task.CompletedTask;
        }
    }
}
