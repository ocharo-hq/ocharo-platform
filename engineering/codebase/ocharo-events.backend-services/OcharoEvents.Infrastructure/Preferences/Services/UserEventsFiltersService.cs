using OcharoEvents.Application.Access.Models;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Application.Preferences.Repositories;
using OcharoEvents.Infrastructure.Preferences.Parsers;
using WoW.Two.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Infrastructure.Preferences.Services;

/// <summary>Provides a person's saved Events filters: reading them, saving them from a request body and deleting them, each
/// for the person and organization the resolved access names, so a person reaches only their own row.</summary>
/// <remarks>The service stores no event data. A save replaces the whole set (the last write wins) and stamps it with the
/// clock's instant to the millisecond, the precision the answer and the next read agree on.</remarks>
public sealed class UserEventsFiltersService(
    IUserEventsFiltersRepository repository,
    EventsFiltersParser parser,
    TimeProvider time)
{
    /// <summary>Gets what the person saved for the organization.</summary>
    /// <param name="access">The signed-in person and the organization the route names.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The saved filters, or null when nothing is saved.</returns>
    public Task<SavedEventsFiltersModel?> GetAsync(OrganizationAccess access, CancellationToken token)
    {
        ArgumentNullException.ThrowIfNull(access);

        return repository.GetAsync(
            access.UserId,
            access.OrganizationId,
            token);
    }

    /// <summary>Parses a request body and replaces what the person saved for the organization with it.</summary>
    /// <param name="access">The signed-in person and the organization the route names.</param>
    /// <param name="body">The save request's UTF-8 body.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>What was saved, or the validation error that refused the body, with nothing saved.</returns>
    public async Task<Result<SavedEventsFiltersModel>> SaveAsync(
        OrganizationAccess access,
        ReadOnlyMemory<byte> body,
        CancellationToken token)
    {
        ArgumentNullException.ThrowIfNull(access);

        if (parser.Parse(body).IsFailure(out var error, out var filters))
            return Result<SavedEventsFiltersModel>.Fail(error);

        var now = time.GetUtcNow();
        var saved = new SavedEventsFiltersModel
        {
            Filters = filters,
            UpdatedAtUtc = new DateTimeOffset(now.Ticks - now.Ticks % TimeSpan.TicksPerMillisecond, TimeSpan.Zero),
        };
        await repository.SaveAsync(
            access.UserId,
            access.OrganizationId,
            saved,
            token);

        return Result<SavedEventsFiltersModel>.Ok(saved);
    }

    /// <summary>Deletes what the person saved for the organization; nothing saved is not a failure.</summary>
    /// <param name="access">The signed-in person and the organization the route names.</param>
    /// <param name="token">The token that cancels the call.</param>
    public Task DeleteAsync(OrganizationAccess access, CancellationToken token)
    {
        ArgumentNullException.ThrowIfNull(access);

        return repository.DeleteAsync(
            access.UserId,
            access.OrganizationId,
            token);
    }
}
