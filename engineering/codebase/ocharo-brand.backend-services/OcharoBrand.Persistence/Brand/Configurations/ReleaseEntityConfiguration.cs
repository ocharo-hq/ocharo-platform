using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Persistence.Brand.Configurations;

/// <summary>Configures a release entity and its releases table.</summary>
public sealed class ReleaseEntityConfiguration : IEntityTypeConfiguration<ReleaseEntity>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<ReleaseEntity> builder)
    {
        builder
            .ToTable("releases");

        builder
            .HasKey(entity => entity.Version);

        builder
            .Property(entity => entity.Version)
            .ValueGeneratedNever();
    }
}
