using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Persistence.Brand.Configurations;

/// <summary>Configures a logo version entity and its logo_versions table.</summary>
public sealed class LogoVersionEntityConfiguration : IEntityTypeConfiguration<LogoVersionEntity>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<LogoVersionEntity> builder)
    {
        builder
            .ToTable("logo_versions");

        builder
            .HasKey(entity => entity.Id);

        builder
            .Property(entity => entity.Id)
            .ValueGeneratedNever();
    }
}
