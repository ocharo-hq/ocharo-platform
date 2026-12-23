namespace BrandWorkspace.Domain.Sourcing.Enums;

/// <summary>Refers to how a media item was captured.</summary>
public enum MediaCaptureType
{
    /// <summary>Refers to the file the supplier sent.</summary>
    Original,

    /// <summary>Refers to a screenshot of what the supplier showed.</summary>
    Screenshot,

    /// <summary>Refers to a file made from another one.</summary>
    Derived,
}
