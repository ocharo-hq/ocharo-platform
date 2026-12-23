using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>Calls the catalogue API over HTTP, as the web app does.</summary>
public static class CatalogueHttp
{
    /// <summary>Reads a route and returns the envelope's data; any failure throws with the answer.</summary>
    public static Task<JsonElement> DataAsync(this HttpClient client, string path)
    {
        return client.DataAsync(HttpMethod.Get, path);
    }

    /// <summary>Sends a write and returns the envelope's data; any failure throws with the answer.</summary>
    public static async Task<JsonElement> DataAsync(
        this HttpClient client,
        HttpMethod method,
        string path,
        object? body = null)
    {
        using var response = await client.SendJsonAsync(method, path, body);
        var text = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue("{0} {1} answered {2}: {3}", method, path, response.StatusCode, text);
        return text.Length == 0 ? default : JsonSerializer.Deserialize<JsonElement>(text).GetProperty("data");
    }

    /// <summary>Sends a call that has to fail with <paramref name="status"/> and returns its problem.</summary>
    public static async Task<JsonElement> ProblemAsync(
        this HttpClient client,
        HttpStatusCode status,
        HttpMethod method,
        string path,
        object? body = null)
    {
        using var response = await client.SendJsonAsync(method, path, body);
        var text = await response.Content.ReadAsStringAsync();
        response.StatusCode.Should().Be(status, "{0} {1} answered: {2}", method, path, text);
        return JsonSerializer.Deserialize<JsonElement>(text);
    }

    /// <summary>Reads the newest product releases, newest first.</summary>
    public static async Task<JsonElement> ReleasesAsync(this HttpClient client)
    {
        return (await client.DataAsync("/api/catalogue/releases?pageSize=100")).GetProperty("items");
    }

    /// <summary>Publishes the products as they are saved now, after reading what that changes.</summary>
    public static async Task<JsonElement> PublishProductsAsync(this HttpClient client, bool allowRemovals = false)
    {
        var changes = await client.DataAsync("/api/catalogue/releases/changes");
        var body = new { fingerprint = changes.GetProperty("fingerprint").GetString(), note = "Reviewed", allowRemovals };
        return await client.DataAsync(HttpMethod.Post, "/api/catalogue/releases", body);
    }

    /// <summary>Prepares a release of a design as the designer does: the preparation, then the files.</summary>
    public static async Task<JsonElement> PrepareReleaseAsync(this HttpClient client, string design, int revision = 1)
    {
        var fingerprint = (await client.DataAsync($"{design}/preparation")).Text("fingerprint");
        using var form = new MultipartFormDataContent
        {
            { new StringContent(JsonSerializer.Serialize(new { expectedRevision = revision, fingerprint })), "metadata" },
        };
        foreach (var (name, bytes) in ReleaseSeeder.Artifacts())
        {
            var file = new ByteArrayContent(bytes);
            var isPdf = name.EndsWith(".pdf", StringComparison.Ordinal);
            file.Headers.ContentType = new MediaTypeHeaderValue(isPdf ? "application/pdf" : "image/png");
            form.Add(file, "files", name);
        }

        using var prepared = await client.PostAsync($"{design}/prepare", form);
        var text = await prepared.Content.ReadAsStringAsync();
        prepared.IsSuccessStatusCode.Should().BeTrue("the preparation answered: {0}", text);
        return JsonSerializer.Deserialize<JsonElement>(text).GetProperty("data");
    }

    /// <summary>Gets a member's text; null when the member is absent or null.</summary>
    public static string? Text(this JsonElement item, string name)
    {
        return item.TryGetProperty(name, out var value) && value.ValueKind is not JsonValueKind.Null ? value.ToString() : null;
    }

    private static async Task<HttpResponseMessage> SendJsonAsync(
        this HttpClient client,
        HttpMethod method,
        string path,
        object? body)
    {
        using var request = new HttpRequestMessage(method, path);
        request.Content = body is null ? null : JsonContent.Create(body);
        return await client.SendAsync(request);
    }
}
