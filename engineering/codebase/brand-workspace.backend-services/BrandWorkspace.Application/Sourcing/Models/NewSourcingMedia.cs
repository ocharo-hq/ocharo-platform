using BrandWorkspace.Domain.Sourcing.Enums;

namespace BrandWorkspace.Application.Sourcing.Models;

/// <summary>Inspected bytes plus the operator-supplied description of one media item.</summary>
public sealed record NewSourcingMedia(
    Guid? SupplierId,
    InspectedMedia Content,
    MediaCaptureType Capture,
    string OriginalName,
    string Caption,
    string? SourceLabel,
    string? SourceMessageId,
    DateTimeOffset? ReceivedAt);
