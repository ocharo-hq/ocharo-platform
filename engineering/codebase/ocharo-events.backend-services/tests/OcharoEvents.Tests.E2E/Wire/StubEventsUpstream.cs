using System.Collections.Concurrent;
using System.Net;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using WoD.Sdk.Beta.Be.Events.Client;
using WoD.Sdk.Beta.Be.Http.Auth.OAuth2;

namespace OcharoEvents.Tests.E2E.Wire;

/// <summary>Stands in for Identity's token endpoint and WoD Events on the wire, under the real Events client.</summary>
internal sealed class StubEventsUpstream : HttpMessageHandler
{
    /// <summary>The token endpoint the test hosts' authority names.</summary>
    public const string TokenUrl = "https://identity.example.test/connect/token";

    /// <summary>The token every exchange answers.</summary>
    public const string AccessToken = "events-token";

    /// <summary>Gets the requests Events received, in order.</summary>
    public ConcurrentQueue<SentRequest> Requests { get; } = new();

    /// <summary>Gets the forms the token endpoint received, in order.</summary>
    public ConcurrentQueue<IReadOnlyDictionary<string, string>> TokenForms { get; } = new();

    /// <summary>Gets or sets what Events answers.</summary>
    public Func<SentRequest, HttpResponseMessage> Answer { get; set; } = new WireAnswers().For;

    /// <summary>Gets or sets what the token endpoint answers.</summary>
    public Func<HttpResponseMessage> TokenAnswer { get; set; } =
        () => Json(HttpStatusCode.OK,
            $$"""{"access_token":"{{AccessToken}}","token_type":"Bearer","expires_in":3600}""");

    /// <summary>Builds a host whose Events client and token client both end in this stub.</summary>
    /// <param name="logs">Where the host's log events go.</param>
    /// <returns>The host.</returns>
    public EventsHost CreateHost(CapturedLogs? logs = null) => EventsHost.Create(
        new Dictionary<string, string?>(),
        logs: logs,
        services: services =>
        {
            services.AddHttpClient(EventsClientConstants.HttpClientName).ConfigurePrimaryHttpMessageHandler(() => this);
            services.AddHttpClient(OAuth2HttpClientNames.TokenEndpoint).ConfigurePrimaryHttpMessageHandler(() => this);
        });

    /// <summary>Builds a JSON response.</summary>
    /// <param name="status">The status.</param>
    /// <param name="json">The body.</param>
    /// <returns>The response.</returns>
    public static HttpResponseMessage Json(HttpStatusCode status, string json) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken);
        if (request.RequestUri!.AbsoluteUri == TokenUrl)
        {
            TokenForms.Enqueue(
                QueryHelpers.ParseQuery(body).ToDictionary(field => field.Key, field => field.Value.ToString()));
            return TokenAnswer();
        }

        var sent = new SentRequest(request.Method, request.RequestUri, request.Headers.Authorization?.ToString(), body);
        Requests.Enqueue(sent);
        return Answer(sent);
    }
}
