using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using OcharoBrand.Domain.Brand.Entities;
using WoD.Sdk.Beta.Be.Data.EntityFrameworkCore.Naming;

namespace OcharoBrand.Persistence.Brand.Configurations;

/// <summary>Configures an appearance entity and its appearances table.</summary>
public sealed class AppearanceEntityConfiguration : IEntityTypeConfiguration<AppearanceEntity>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<AppearanceEntity> builder)
    {
        builder
            .ToTable("appearances");

        builder
            .HasKey(entity => entity.Id);

        builder
            .Property(entity => entity.Id)
            .ValueGeneratedNever();

        builder
            .Property(entity => entity.Revision)
            .IsConcurrencyToken();

        builder
            .Property(entity => entity.Status)
            .HasEnumStringConversion();
    }
}
