using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Persistence.Brand.Configurations;

/// <summary>Configures a draft revision entity and its draft_revisions table.</summary>
public sealed class DraftRevisionEntityConfiguration : IEntityTypeConfiguration<DraftRevisionEntity>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<DraftRevisionEntity> builder)
    {
        builder
            .ToTable("draft_revisions");

        builder
            .HasKey(entity => entity.Id);

        builder
            .Property(entity => entity.Id)
            .ValueGeneratedNever();
    }
}
