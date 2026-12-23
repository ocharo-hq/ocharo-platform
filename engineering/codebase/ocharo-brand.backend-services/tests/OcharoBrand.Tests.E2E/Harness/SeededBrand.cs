using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Npgsql;

namespace OcharoBrand.Tests.Harness;

/// <summary>A host over a fresh seeded store with release 1, whose clock moves only when a test moves it.</summary>
internal sealed class SeededBrand : IAsyncDisposable
{
    public SeededBrand(Dictionary<string, string?>? settings = null, Action<IServiceCollection>? services = null)
    {
        Factory = Workspace.Factory(settings ?? [], collection =>
        {
            collection.AddSingleton<TimeProvider>(Time);
            services?.Invoke(collection);
        });
    }

    public FilesWorkspace Workspace { get; } = new();

    public FakeTimeProvider Time { get; } = new(DateTimeOffset.UtcNow);

    public WebApplicationFactory<Program> Factory { get; }

    public HttpClient Anonymous() => BrandTestIdentity.Anonymous(Factory);

    public Task<HttpClient> OwnerAsync() => BrandTestIdentity.SignedIn(Factory, BrandTestIdentity.Owner);

    public Task<HttpClient> EditorAsync() => BrandTestIdentity.SignedIn(Factory, BrandTestIdentity.Editor);

    /// <summary>The <c>data</c> of a private route.</summary>
    public static async Task<JsonElement> GetAsync(HttpClient client, string path) =>
        (await client.GetFromJsonAsync<JsonElement>(path)).GetProperty("data");

    /// <summary>The <c>data</c> of an answer, which must be a success.</summary>
    public static async Task<JsonElement> DataAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue(body);
        return JsonDocument.Parse(body).RootElement.GetProperty("data");
    }

    /// <summary>The problem's <c>brandCode</c>.</summary>
    public static async Task<string?> BrandCodeAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).TryGetProperty("brandCode", out var code) ? code.GetString() : null;

    /// <summary>Uploads <paramref name="bytes"/> to a slot.</summary>
    public static async Task<HttpResponseMessage> UploadAsync(HttpClient client, string slot, byte[] bytes, string? note = null, string name = "upload.png")
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "file", name);
        if (note is not null) form.Add(new StringContent(note), "note");
        return await client.PostAsync($"/api/brand/logos/{slot}", form);
    }

    /// <summary>Uploads a stand-in logo and returns its version id.</summary>
    public static async Task<string> UploadLogoAsync(HttpClient client, string slot, byte shade) =>
        (await DataAsync(await UploadAsync(client, slot, TestArtwork.Png(shade)))).GetProperty("id").GetString()!;

    /// <summary>Runs one statement on this brand's own database.</summary>
    public async Task ExecuteAsync(string sql)
    {
        await using var dataSource = NpgsqlDataSource.Create(Workspace.Database);
        await using var command = dataSource.CreateCommand(sql);
        await command.ExecuteNonQueryAsync();
    }

    /// <summary>Reads one value of this brand's own database.</summary>
    public async Task<T> ScalarAsync<T>(string sql)
    {
        await using var dataSource = NpgsqlDataSource.Create(Workspace.Database);
        await using var command = dataSource.CreateCommand(sql);
        return (T)(await command.ExecuteScalarAsync())!;
    }

    public async ValueTask DisposeAsync() => await Workspace.DisposeAsync();
}
