using OcharoBrand.Domain.Brand;

namespace OcharoBrand.Application.Brand.Models;

/// <summary>Represents the file a slot shows in the public kit.</summary>
/// <param name="Version">The logo version the slot shows.</param>
/// <param name="FromAppearance">Whether an active appearance chose the file.</param>
/// <param name="FileId">The WoD Files file holding it; none while it is only in the local blob folder.</param>
public sealed record PublicKitLogo(LogoVersion Version, bool FromAppearance, string? FileId);
