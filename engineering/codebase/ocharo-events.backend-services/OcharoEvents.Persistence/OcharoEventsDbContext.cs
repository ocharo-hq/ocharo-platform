using Microsoft.EntityFrameworkCore;

namespace OcharoEvents.Persistence;

/// <summary>Holds the readiness check's handle on the product database; it maps no table.</summary>
public sealed class OcharoEventsDbContext(DbContextOptions<OcharoEventsDbContext> options) : DbContext(options)
{
    /// <inheritdoc />
    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.HasDefaultSchema(EventsDatabaseConstants.Schema);
}
