namespace OcharoEvents.Tests.E2E.Wire;

/// <summary>One request the service sent to WoD Events.</summary>
/// <param name="Method">The HTTP method.</param>
/// <param name="Uri">The absolute address, query included.</param>
/// <param name="Authorization">The <c>Authorization</c> header; null when none was sent.</param>
/// <param name="Body">The body's text; null when there is none.</param>
internal sealed record SentRequest(HttpMethod Method, Uri Uri, string? Authorization, string? Body);
