using Microsoft.EntityFrameworkCore;

namespace OcharoEvents.Persistence;

/// <summary>EF Core context over schema <c>ocharo_events</c> of the product database (PostgreSQL). The service keeps no
/// event rows (WoW2 Events holds them), so it maps no table: it is the readiness probe's handle on the database, and the
/// key ring and the saved Events filters read their tables through <see cref="PostgresXmlRepository"/> and the
/// preferences repository, over the shared data source.</summary>
public sealed class OcharoEventsDbContext(DbContextOptions<OcharoEventsDbContext> options) : DbContext(options)
{
    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.HasDefaultSchema(EventsDatabaseConstants.Schema);
}
