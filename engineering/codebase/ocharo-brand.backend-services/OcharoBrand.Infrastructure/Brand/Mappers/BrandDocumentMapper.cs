using System.Text.Json;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Entities;
using WoD.Sdk.Beta.Be.Foundation.Serialization;

namespace OcharoBrand.Infrastructure.Brand.Mappers;

/// <summary>Maps brand documents to and from their rows, and rows to the models the API answers.</summary>
public static class BrandDocumentMapper
{
    /// <summary>Maps a draft row to its document.</summary>
    public static BrandDraft ToDraft(this DraftEntity entity)
    {
        return Read<BrandDraft>(entity.Json);
    }

    /// <summary>Maps a draft to its row.</summary>
    public static DraftEntity ToEntity(this BrandDraft draft, int revision, DateTimeOffset updatedAt, BrandActor? actor)
    {
        return new DraftEntity
        {
            Id = BrandDraftConstants.DraftId,
            Revision = revision,
            UpdatedAt = updatedAt,
            UpdatedBySubject = actor?.Subject,
            UpdatedByName = actor?.Name,
            Json = Write(draft),
        };
    }

    /// <summary>Maps a release row to its document.</summary>
    public static BrandRelease ToRelease(this ReleaseEntity entity)
    {
        return Read<BrandRelease>(entity.Json);
    }

    /// <summary>Maps a release to its row.</summary>
    public static ReleaseEntity ToEntity(this BrandRelease release, BrandActor? actor)
    {
        return new ReleaseEntity
        {
            Version = release.Version,
            PublishedAt = release.PublishedAt,
            PublishedBySubject = actor?.Subject,
            PublishedByName = actor?.Name,
            Json = Write(release),
        };
    }

    /// <summary>Maps a logo version row to its document.</summary>
    public static LogoVersion ToLogoVersion(this LogoVersionEntity entity)
    {
        return Read<LogoVersion>(entity.Json);
    }

    /// <summary>Maps a logo version to its row.</summary>
    public static LogoVersionEntity ToEntity(this LogoVersion version, DateTimeOffset? approvedAt, BrandActor? approvedBy)
    {
        return new LogoVersionEntity
        {
            Id = version.Id,
            Slot = version.Slot,
            Sha256 = version.Sha256,
            UploadedAt = version.UploadedAt,
            ApprovedAt = approvedAt,
            ApprovedBySubject = approvedBy?.Subject,
            ApprovedByName = approvedBy?.Name,
            Json = Write(version),
        };
    }

    /// <summary>Maps a logo version row to the model the API answers.</summary>
    public static LogoVersionModel ToModel(this LogoVersionEntity entity)
    {
        var version = entity.ToLogoVersion();
        return new LogoVersionModel
        {
            Id = version.Id,
            Slot = version.Slot,
            Sha256 = version.Sha256,
            FileName = version.FileName,
            ContentType = version.ContentType,
            ByteLength = version.ByteLength,
            Width = version.Width,
            Height = version.Height,
            HasPreview = version.HasPreview,
            Status = LogoStatusMapper.ToLogoStatus(version.Status),
            Note = version.Note,
            SourcePath = version.SourcePath,
            UploadedAt = version.UploadedAt,
            ApprovedAt = entity.ApprovedAt,
            ApprovedBy = ToActor(entity.ApprovedBySubject, entity.ApprovedByName),
        };
    }

    /// <summary>Maps an appearance row to its document.</summary>
    public static BrandAppearance ToAppearance(this AppearanceEntity entity)
    {
        return Read<BrandAppearance>(entity.Json);
    }

    /// <summary>Writes an appearance's document.</summary>
    public static string ToJson(this BrandAppearance appearance)
    {
        return Write(appearance);
    }

    /// <summary>Maps an appearance row to the model the API answers.</summary>
    public static AppearanceModel ToModel(this AppearanceEntity entity)
    {
        var appearance = entity.ToAppearance();
        return new AppearanceModel
        {
            Id = entity.Id,
            Revision = entity.Revision,
            Name = appearance.Name,
            StartsAt = entity.StartsAt,
            EndsAt = entity.EndsAt,
            Status = entity.Status,
            Overrides = appearance.Overrides,
            AccentHex = appearance.AccentHex,
            Note = appearance.Note,
            LinkLabel = appearance.LinkLabel,
            LinkUrl = appearance.LinkUrl,
            ScheduledBy = ToActor(entity.ScheduledBySubject, entity.ScheduledByName),
            UpdatedAt = entity.UpdatedAt,
            UpdatedBy = ToActor(entity.UpdatedBySubject, entity.UpdatedByName),
        };
    }

    /// <summary>Maps an actor's columns to the actor; none for the seed's rows and rows older than actors.</summary>
    public static BrandActor? ToActor(string? subject, string? name)
    {
        return subject is null ? null : new BrandActor(subject, name);
    }

    private static string Write<T>(T document)
    {
        return JsonSerializer.Serialize(document, StoredJsonConstants.Default);
    }

    private static T Read<T>(string json)
    {
        return JsonSerializer.Deserialize<T>(json, StoredJsonConstants.Default)
            ?? throw new InvalidOperationException($"Stored {typeof(T).Name} is empty.");
    }
}
