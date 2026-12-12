namespace BrandWorkspace.Application.Preparation.Models;

/// <summary>Represents the WoD Files file holding an export's ZIP, or none while PostgreSQL alone holds it.</summary>
/// <param name="FileId">The file's id, if Files holds the ZIP.</param>
public sealed record ExportFileLookup(string? FileId);
