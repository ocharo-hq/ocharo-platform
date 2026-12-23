using OcharoEvents.Application.Access.Models;
using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Application.Preferences.Repositories;
using OcharoEvents.Infrastructure.Preferences.Parsers;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Infrastructure.Preferences.Services;

/// <summary>Provides reading, saving and deleting a person's saved Events filters.</summary>
/// <remarks>A save replaces the set, stamped to the millisecond so its answer and the next read agree.</remarks>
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
    /// <returns>What was saved, or the error that refused the body or its stale revision, with nothing saved.</returns>
    public async Task<Result<SavedEventsFiltersModel>> SaveAsync(
        OrganizationAccess access,
        ReadOnlyMemory<byte> body,
        CancellationToken token)
    {
        ArgumentNullException.ThrowIfNull(access);

        if (parser.Parse(body).IsFailure(out var error, out var save))
            return Result<SavedEventsFiltersModel>.Fail(error);

        var now = time.GetUtcNow();
        var saved = new SavedEventsFiltersModel
        {
            Filters = save.Filters,
            UpdatedAtUtc = new DateTimeOffset(now.Ticks - now.Ticks % TimeSpan.TicksPerMillisecond, TimeSpan.Zero),
        };
        var revision = await repository.SaveAsync(
            access.UserId,
            access.OrganizationId,
            saved,
            save.ExpectedRevision,
            token);

        return revision is { } stored
            ? Result<SavedEventsFiltersModel>.Ok(saved with { Revision = stored })
            : Result<SavedEventsFiltersModel>.Fail(
                OcharoEventsErrors.Conflict("The saved filters changed since they were read."));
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
