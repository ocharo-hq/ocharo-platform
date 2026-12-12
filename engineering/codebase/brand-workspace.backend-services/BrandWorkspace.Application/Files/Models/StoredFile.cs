namespace BrandWorkspace.Application.Files.Models;

/// <summary>A file Desk holds in WoD Files.</summary>
public sealed record StoredFile(string Id, string Sha256, long Size);
