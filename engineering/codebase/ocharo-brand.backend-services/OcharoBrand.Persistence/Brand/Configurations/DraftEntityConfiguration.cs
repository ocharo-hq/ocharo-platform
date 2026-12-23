using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Persistence.Brand.Configurations;

/// <summary>Configures the draft entity and its drafts table.</summary>
public sealed class DraftEntityConfiguration : IEntityTypeConfiguration<DraftEntity>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<DraftEntity> builder)
    {
        builder
            .ToTable("drafts");

        builder
            .HasKey(entity => entity.Id);

        builder
            .Property(entity => entity.Id)
            .ValueGeneratedNever();

        builder
            .Property(entity => entity.Revision)
            .IsConcurrencyToken();
    }
}
