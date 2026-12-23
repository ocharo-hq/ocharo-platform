using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Persistence.Brand.Configurations;

/// <summary>Configures a public kit consumer entity and its consumers table.</summary>
public sealed class ConsumerEntityConfiguration : IEntityTypeConfiguration<ConsumerEntity>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<ConsumerEntity> builder)
    {
        builder
            .ToTable("consumers");

        builder
            .HasKey(entity => entity.App);

        builder
            .Property(entity => entity.App)
            .ValueGeneratedNever();
    }
}
