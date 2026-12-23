using System.Globalization;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using WoD.Sdk.Beta.Be.Identity.Bff;
using WoD.Sdk.Beta.Be.Identity.Core.Organizations;

namespace OcharoEvents.Tests.Harness;

/// <summary>Stands in for the Identity BFF cookie: a request naming a test person is that person.</summary>
internal static class EventsTestIdentity
{
    /// <summary>Names the person a request signs in as.</summary>
    public const string PersonHeader = "X-Test-Person";

    /// <summary>The session cookie's name in the test hosts.</summary>
    public const string CookieName = "__Host-ocharo-events";

    /// <summary>Ocharo's organization in the test hosts.</summary>
    public static readonly Guid Organization = Guid.Parse("5f0c9b1e-4a7d-4c2e-9b8a-1d2e3f405162");

    /// <summary>Another organization, whose events an Ocharo member must never reach.</summary>
    public static readonly Guid OtherOrganization = Guid.Parse("0b6f1c2d-3e4f-4a5b-8c6d-7e8f90a1b2c3");

    /// <summary>A signed-in person; a null <paramref name="OrganizationId"/> carries no organization claims.</summary>
    /// <param name="Subject">The person's subject.</param>
    /// <param name="OrganizationId">The active organization.</param>
    /// <param name="Role">The role there.</param>
    /// <param name="Name">The display name.</param>
    /// <param name="Email">The email.</param>
    public sealed record Person(string Subject, Guid? OrganizationId, string? Role, string Name, string Email);

    public static readonly Person Owner = new("owner-sub", Organization, "owner", "Malika Owner", "owner@example.test");
    public static readonly Person Editor = new("editor-sub", Organization, "editor", "Aziz Editor", "editor@example.test");
    public static readonly Person Viewer = new("viewer-sub", Organization, "viewer", "Nodira Viewer", "viewer@example.test");
    public static readonly Person Billing = new("billing-sub", Organization, "billing", "Bobur Billing", "billing@example.test");
    public static readonly Person Outsider = new("outsider-sub", OtherOrganization, "owner", "Other Owner", "other@example.test");
    public static readonly Person Unaffiliated = new("unaffiliated-sub", null, null, "No Organization", "none@example.test");

    private static readonly Dictionary<string, Person> People = new[] { Owner, Editor, Viewer, Billing, Outsider, Unaffiliated }
        .ToDictionary(person => person.Subject, StringComparer.Ordinal);

    /// <summary>Holds the settings a test host boots with, no network call needed.</summary>
    /// <param name="database">An existing database, else a fresh one.</param>
    /// <returns>The settings.</returns>
    public static Dictionary<string, string?> Settings(string? database = null) => new()
    {
        ["Identity:Client:Authority"] = "https://identity.example.test/",
        ["Identity:Client:ClientId"] = "ocharo-events",
        ["Identity:Client:ClientSecret"] = "test-secret",
        ["Identity:Client:CookieName"] = CookieName,
        ["Events:BaseUrl"] = EventsHost.EventsUrl,
        ["ConnectionStrings:Database"] = database ?? EventsTestDatabase.CreateAsync().GetAwaiter().GetResult(),
        [WoD.Sdk.Beta.Be.Data.Migrations.Bespoke.MigrationConstants.OwnerInstanceConfigurationKey] = EventsTestDatabase.OwnerInstance,
    };

    /// <summary>Replaces the BFF cookie scheme's handler with the header-driven test handler.</summary>
    /// <param name="services">The host's services.</param>
    public static void Use(IServiceCollection services)
    {
        services.PostConfigure<AuthenticationOptions>(options =>
        {
            foreach (var scheme in options.Schemes.Where(scheme => scheme.Name == BffAuthenticationSchemeConstants.Cookie))
                scheme.HandlerType = typeof(Handler);
        });
    }

    /// <summary>A client over HTTPS that stays anonymous.</summary>
    /// <param name="factory">The test host.</param>
    /// <returns>The client.</returns>
    public static HttpClient Anonymous(WebApplicationFactory<Program> factory) =>
        factory.CreateClient(new WebApplicationFactoryClientOptions
        { BaseAddress = new Uri("https://localhost"), HandleCookies = false, AllowAutoRedirect = false });

    /// <summary>Gets a client over HTTPS signed in as a test person.</summary>
    /// <param name="factory">The test host.</param>
    /// <param name="person">Who signs in.</param>
    /// <param name="csrf">Whether every request carries the CSRF token.</param>
    /// <returns>The client.</returns>
    public static async Task<HttpClient> SignedIn(WebApplicationFactory<Program> factory, Person person, bool csrf = true)
    {
        var client = Anonymous(factory);
        client.DefaultRequestHeaders.Add(PersonHeader, person.Subject);
        if (csrf)
            client.DefaultRequestHeaders.Add("X-Csrf-Token", (await SessionAsync(client)).GetProperty("csrfToken").GetString());
        return client;
    }

    /// <summary>The session route's <c>data</c>.</summary>
    /// <param name="client">A client.</param>
    /// <returns>The data object.</returns>
    public static async Task<JsonElement> SessionAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<JsonElement>("/api/identity/session")).GetProperty("data");

    /// <summary>Holds the <c>events</c> permissions the deployed Identity grants a role.</summary>
    /// <param name="role">The role.</param>
    /// <returns>The permissions.</returns>
    private static string[] Permissions(string role) => role switch
    {
        "owner" or "admin" => ["events:read", "events:track", "events:review", "events:admin"],
        "editor" => ["events:read", "events:track"],
        "viewer" => ["events:read"],
        _ => []
    };

    private sealed class Handler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue(PersonHeader, out var subject) || !People.TryGetValue(subject.ToString(), out var person))
                return Task.FromResult(AuthenticateResult.NoResult());
            var session = "sid-" + person.Subject;
            var claims = new List<Claim> { new("sub", person.Subject), new("sid", session), new("name", person.Name), new("email", person.Email) };
            if (person.OrganizationId is { } organization && person.Role is { } role)
            {
                var id = organization.ToString("D", CultureInfo.InvariantCulture);
                claims.Add(new Claim(OrganizationClaimTypeConstants.Id, id));
                claims.Add(new Claim(OrganizationClaimTypeConstants.Role, $"{id}:{role}"));
                claims.Add(new Claim(OrganizationClaimTypeConstants.Name, "Ocharo"));
                claims.Add(new Claim(OrganizationClaimTypeConstants.Slug, "ocharo"));
                claims.AddRange(Permissions(role).Select(permission => new Claim(OrganizationClaimTypeConstants.Permission, $"{id}:{permission}")));
            }
            // The BFF's session reference, which the session route binds its CSRF token to.
            var properties = new AuthenticationProperties { ExpiresUtc = DateTimeOffset.UtcNow.AddHours(1) };
            properties.Items[".bff.sid"] = session;
            properties.Items[".bff.ref"] = "test-reference";
            // The session's access token, which the real Events client exchanges for one Events accepts.
            properties.StoreTokens(
                [new AuthenticationToken { Name = "access_token", Value = "subject-token-" + person.Subject }]);
            var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, Scheme.Name, "name", "role"));
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, properties, Scheme.Name)));
        }
    }
}
