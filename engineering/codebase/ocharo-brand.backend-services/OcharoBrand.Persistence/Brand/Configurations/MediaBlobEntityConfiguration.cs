using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Persistence.Brand.Configurations;

/// <summary>Configures a stored image entity and its media_blobs table.</summary>
public sealed class MediaBlobEntityConfiguration : IEntityTypeConfiguration<MediaBlobEntity>
{
    /// <inheritdoc />
    public void Configure(EntityTypeBuilder<MediaBlobEntity> builder)
    {
        builder
            .ToTable("media_blobs");

        builder
            .HasKey(entity => entity.Sha256);

        builder
            .Property(entity => entity.Sha256)
            .ValueGeneratedNever();
    }
}
