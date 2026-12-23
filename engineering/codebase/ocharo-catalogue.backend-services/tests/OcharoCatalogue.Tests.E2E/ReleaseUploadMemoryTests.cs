using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Xunit.Abstractions;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>What the artifacts of one preparation cost in memory; it runs alone, since it reads the process.</summary>
[Collection(nameof(ReleaseUploadMemoryTests))]
[CollectionDefinition(nameof(ReleaseUploadMemoryTests), DisableParallelization = true)]
public sealed class ReleaseUploadMemoryTests(ITestOutputHelper output) : IAsyncDisposable
{
    private const int Pages = 6;
    private const int PageBytes = 10 * 1024 * 1024;

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Fact]
    public async Task Prepare_ShouldLeaveTheArtifactsOnDisk_WhenTheyAreLarge()
    {
        // Over a socket, as deployed: the in-memory test server copies every body it passes on.
        host.Factory.UseKestrel(options => options.Listen(IPAddress.Loopback, 0));
        host.Factory.StartServer();
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        var address = host.Factory.ClientOptions.BaseAddress.ToString();
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner, address);
        var saved = await client.PostAsJsonAsync("/api/catalogue/designs", new { title = "Spring", snapshot = Snapshot() });
        var id = (await saved.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("data").GetProperty("id").GetGuid();
        var preparation = await client.GetFromJsonAsync<JsonElement>($"/api/catalogue/designs/{id}/preparation");
        using var form = Form(preparation.GetProperty("data").GetProperty("fingerprint").GetString()!, out var total);

        var before = GC.GetTotalAllocatedBytes(true);
        using var prepared = await client.PostAsync($"/api/catalogue/designs/{id}/prepare", form);
        var allocated = GC.GetTotalAllocatedBytes(true) - before;

        output.WriteLine($"{total >> 20} MiB sent, {allocated >> 20} MiB allocated");
        prepared.StatusCode.Should().Be(HttpStatusCode.OK);
        allocated.Should().BeLessThan(total, "holding the artifacts even once takes as much as was sent");
    }

    private static MultipartFormDataContent Form(string fingerprint, out long total)
    {
        var page = Pdf(1, PageBytes);
        var whole = Pdf(Pages, PageBytes);
        var image = CatalogueHarness.Png(81, 420, 594);
        var form = new MultipartFormDataContent
        {
            { new StringContent(JsonSerializer.Serialize(new { expectedRevision = 1, fingerprint })), "metadata" },
        };
        for (var number = 0; number < Pages; number++)
        {
            Add(form, $"page-p{number}.pdf", "application/pdf", page);
            Add(form, $"page-p{number}.png", "image/png", image);
        }

        Add(form, "catalogue.pdf", "application/pdf", whole);
        total = (Pages * ((long)page.Length + image.Length)) + whole.Length;
        return form;
    }

    private static void Add(MultipartFormDataContent form, string name, string type, byte[] bytes)
    {
        // Sent in small pieces, so the measurement holds the host's own reads and not the test's.
        var file = new StreamContent(new MemoryStream(bytes, false));
        file.Headers.ContentType = new MediaTypeHeaderValue(type);
        form.Add(file, "files", name);
    }

    private static JsonNode Snapshot()
    {
        var snapshot = JsonNode.Parse(ReleaseSeeder.Snapshot().GetRawText())!;
        var cover = snapshot["pages"]![0]!;
        var pages = Enumerable.Range(0, Pages).Select(number =>
        {
            var page = cover.DeepClone();
            page["id"] = $"p{number}";
            return page;
        });
        snapshot["pages"] = new JsonArray(pages.ToArray());
        return snapshot;
    }

    // Blank A4 pages beside one stream of random bytes, the weight a photo gives a real page.
    private static byte[] Pdf(int pages, int weight)
    {
        var noise = new byte[weight];
        new Random(pages).NextBytes(noise);
        using var output = new MemoryStream();
        var offsets = new List<long>();
        void Write(string text) => output.Write(Encoding.ASCII.GetBytes(text));
        void Item(string text)
        {
            offsets.Add(output.Length);
            Write($"{offsets.Count} 0 obj\n{text}");
        }

        Write("%PDF-1.4\n");
        Item("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
        Item($"<< /Type /Pages /Count {pages} /Kids [{string.Join(' ', Enumerable.Range(3, pages).Select(number => $"{number} 0 R"))}] >>\nendobj\n");
        for (var number = 0; number < pages; number++)
        {
            Item("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << >> >>\nendobj\n");
        }

        Item($"<< /Length {weight} >>\nstream\n");
        output.Write(noise);
        Write("\nendstream\nendobj\n");
        var table = output.Length;
        Write($"xref\n0 {offsets.Count + 1}\n0000000000 65535 f \n");
        offsets.ForEach(offset => Write($"{offset:D10} 00000 n \n"));
        Write($"trailer\n<< /Size {offsets.Count + 1} /Root 1 0 R >>\nstartxref\n{table}\n%%EOF\n");
        return output.ToArray();
    }
}
