using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using OcharoBrand.Domain.Brand.Entities;
using WoD.Sdk.Beta.Be.Data.EntityFrameworkCore;

namespace OcharoBrand.Persistence;

/// <summary>EF Core context over schema <c>brand</c> of the product database (PostgreSQL), mapped onto the tables the
/// <c>brand</c> migration set creates; the host registers it with snake_case names.</summary>
public sealed class OcharoBrandDbContext(DbContextOptions<OcharoBrandDbContext> options) : AppDbContextBase(options)
{
    /// <summary>Gets the single-row draft.</summary>
    public DbSet<DraftEntity> Drafts => Set<DraftEntity>();

    /// <summary>Gets the draft's saved revisions.</summary>
    public DbSet<DraftRevisionEntity> DraftRevisions => Set<DraftRevisionEntity>();

    /// <summary>Gets the stored images.</summary>
    public DbSet<MediaBlobEntity> MediaBlobs => Set<MediaBlobEntity>();

    /// <summary>Gets the uploaded logo versions.</summary>
    public DbSet<LogoVersionEntity> LogoVersions => Set<LogoVersionEntity>();

    /// <summary>Gets the published releases.</summary>
    public DbSet<ReleaseEntity> Releases => Set<ReleaseEntity>();

    /// <summary>Gets the scheduled and cancelled appearances.</summary>
    public DbSet<AppearanceEntity> Appearances => Set<AppearanceEntity>();

    /// <summary>Gets the apps that read the public kit.</summary>
    public DbSet<ConsumerEntity> Consumers => Set<ConsumerEntity>();

    /// <summary>Stores every instant as UTC: <c>timestamptz</c> keeps the instant, never the offset, and Npgsql refuses any
    /// other offset.</summary>
    protected override void ConfigureConventionsCore(ModelConfigurationBuilder configurationBuilder) =>
        configurationBuilder.Properties<DateTimeOffset>().HaveConversion<UtcDateTimeOffsetConverter>();

    /// <inheritdoc />
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(BrandDatabaseConstants.Schema);
        base.OnModelCreating(modelBuilder);
    }

    /// <summary>Converts an instant to UTC on its way into the store.</summary>
    private sealed class UtcDateTimeOffsetConverter() : ValueConverter<DateTimeOffset, DateTimeOffset>(
        value => value.ToUniversalTime(), value => value.ToUniversalTime());
}
