namespace BrandWorkspace.Application.Sourcing.Models;

/// <summary>Represents the WoD Files call a media row's write makes before it commits.</summary>
public delegate Task SourcingFileAction(string fileId, string sha256, CancellationToken token);
