using System.Text.Json.Serialization;

namespace OcharoTrends.Api.Trends.Models;

/// <summary>A review save; <paramref name="UpdatedAt"/> echoes the video read, null if never reviewed.</summary>
internal sealed record PutVideoReviewRequest(string Status, string Note, [property: JsonRequired] DateTimeOffset? UpdatedAt);
