using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using AwesomeAssertions;
using BrandWorkspace.Api;
using BrandWorkspace.Application.Access.Models;
using BrandWorkspace.Domain.Commerce.Models;
using OcharoBrand.Domain.Brand;
using OcharoCatalogue.Domain.Catalogue.Models;
using SkiaSharp;
using WoD.Sdk.Beta.Be.Testing;

namespace BrandWorkspace.Tests.E2E;

/// <summary>One owner's brand with a saved draft, driven over HTTP as the web app drives it.</summary>
internal sealed class CommerceShop
{
    private static readonly byte[] Pdf =
        Encoding.ASCII.GetBytes("%PDF-1.7\n1 0 obj <</Type /Catalog>> endobj\n%%EOF\n");

    private readonly WebApiTestHost<ApiAssemblyMarker> host;

    private CommerceShop(
        WebApiTestHost<ApiAssemblyMarker> host,
        OrganizationAccess owner,
        HttpClient client,
        Guid brand)
    {
        this.host = host;
        Owner = owner;
        Client = client;
        Brand = brand;
        Path = $"/api/organizations/{owner.OrganizationId}/brands/{brand}/commerce";
        Slug = "publication-" + Guid.NewGuid().ToString("N");
    }

    public OrganizationAccess Owner { get; }
    public HttpClient Client { get; }
    public Guid Brand { get; }
    public string Path { get; }
    public string Slug { get; }

    /// <summary>A catalogue edition prepared into the draft, and the draft revision that holds it.</summary>
    public sealed record Attached(Guid Id, int Revision);

    /// <summary>Opens a brand whose first draft holds the products, approved in English and Russian.</summary>
    public static Task<CommerceShop> OpenAsync(PreparationDatabaseFixture fixture, params string[] products) =>
        OpenAsync(fixture, fixture.Factory, products);

    /// <summary>Opens such a brand through another host over the same database.</summary>
    public static async Task<CommerceShop> OpenAsync(
        PreparationDatabaseFixture fixture,
        WebApiTestHost<ApiAssemblyMarker> host,
        params string[] products)
    {
        var owner = await fixture.CreateOwnerAsync();
        var client = await fixture.LoginAsync(host, owner);
        var brand = (await DataAsync(await client.PostAsJsonAsync(
            $"/api/organizations/{owner.OrganizationId}/brands",
            new { name = "Publication fixture", timeZone = "UTC" }))).GetProperty("id").GetGuid();
        var shop = new CommerceShop(host, owner, client, brand);
        await shop.SaveProductsAsync(0, "Vest", products.Length == 0 ? ["vest"] : products);
        return shop;
    }

    /// <summary>Signs another owner of the organization in.</summary>
    public HttpClient Colleague(string name)
    {
        var subject = Guid.NewGuid().ToString("D");
        DeskTestHost.Register(new(subject, Owner.OrganizationId, "owner", name, $"{subject}@example.test"));
        return DeskTestHost.CreateClient(host, subject);
    }

    /// <summary>Saves the draft with only these products, approved in both languages; returns its revision.</summary>
    public async Task<int> SaveProductsAsync(int revision, string name, params string[] products)
    {
        var snapshot = new CommerceSnapshot
        {
            Slug = Slug,
            Identity = new BrandIdentity { Name = name },
            Products = products.Select(id => new CommerceProduct(new ProductDocument
            {
                Id = id,
                GarmentType = "vest",
                VariantCode = "v01",
                Status = "active",
                Locales = new(
                    ProductLocale.Empty(),
                    new("approved", "Жилет", null, null, null),
                    new("approved", "Vest", null, null, null)),
            })).ToArray(),
        };
        return (await DataAsync(await Client.PutAsJsonAsync(Path, new { expectedRevision = revision, snapshot })))
            .GetProperty("revision")
            .GetInt32();
    }

    /// <summary>Gets the draft as it stands.</summary>
    public async Task<JsonElement> DraftAsync() =>
        (await Client.GetFromJsonAsync<JsonElement>(Path)).GetProperty("data");

    /// <summary>Saves the draft with a change to its snapshot and returns the next revision.</summary>
    public async Task<int> EditAsync(Action<JsonNode> change)
    {
        var draft = await DraftAsync();
        var snapshot = JsonNode.Parse(draft.GetProperty("snapshot").GetRawText())!;
        change(snapshot);
        var saved = await DataAsync(await Client.PutAsJsonAsync(
            Path,
            new { expectedRevision = draft.GetProperty("revision").GetInt32(), snapshot }));
        return saved.GetProperty("revision").GetInt32();
    }

    /// <summary>Returns a product's copy in the draft to an unconfirmed one.</summary>
    public static void Unapprove(JsonNode snapshot, string product, string locale) => snapshot["products"]!.AsArray()
        .Single(item => (string)item!["document"]!["id"]! == product)!["document"]!["locales"]![locale]!["status"] =
        "draft";

    public async Task<Guid> DesignAsync(string slug, string locale, bool pdf = false, params string[] products) =>
        (await DataAsync(await Client.PostAsJsonAsync(
            Designs,
            new { kind = "catalogue", title = "Season", snapshot = Catalogue(slug, locale, pdf, products) })))
            .GetProperty("id")
            .GetGuid();

    public async Task SaveDesignAsync(
        Guid design,
        int revision,
        string slug,
        string locale,
        bool pdf = false,
        params string[] products) =>
        await DataAsync(await Client.PutAsJsonAsync(
            $"{Designs}/{design}",
            new
            {
                title = "Season",
                expectedRevision = revision,
                snapshot = Catalogue(slug, locale, pdf, products),
            }));

    /// <summary>Prepares a saved design revision into the draft at its current revision.</summary>
    public async Task<Attached> AttachAsync(
        Guid design,
        int sourceRevision,
        bool pdf = false,
        CancellationToken token = default)
    {
        using var form = new MultipartFormDataContent();
        form.Add(
            new StringContent(JsonSerializer.Serialize(new
            {
                expectedRevision = (await DraftAsync()).GetProperty("revision").GetInt32(),
                sourceDesignId = design,
                sourceRevision,
            })),
            "metadata");
        if (pdf)
        {
            form.Add(new ByteArrayContent(Pdf), "pdf", "catalogue.pdf");
            form.Add(new ByteArrayContent(Png()), "page-cover.png", "cover.png");
            form.Add(new ByteArrayContent(Pdf), "page-cover.pdf", "cover.pdf");
        }
        var draft = await DataAsync(await Client.PostAsync($"{Path}/catalogue-editions", form, token));
        var edition = draft.GetProperty("snapshot").GetProperty("catalogueEditions").EnumerateArray()
            .Single(item => item.GetProperty("sourceDesignId").GetGuid() == design
                && item.GetProperty("sourceRevision").GetInt32() == sourceRevision);
        return new Attached(edition.GetProperty("id").GetGuid(), draft.GetProperty("revision").GetInt32());
    }

    /// <summary>Sends an edition's publish without checking its answer.</summary>
    public Task<HttpResponseMessage> SendPublishAsync(
        Attached edition,
        bool allowRemovals = false,
        params Guid[] editionIds) =>
        Client.PostAsJsonAsync(
            $"{Path}/catalogue-editions/{edition.Id}/publish",
            new { expectedRevision = edition.Revision, note = "Reviewed", allowRemovals, editionIds });

    /// <summary>Publishes the edition by its id and returns the draft revision the release froze.</summary>
    public async Task<int> PublishAsync(Attached edition, bool allowRemovals = false) =>
        (await DataAsync(await SendPublishAsync(edition, allowRemovals))).GetProperty("sourceRevision").GetInt32();

    /// <summary>Sends a general publish of the draft without checking its answer.</summary>
    public Task<HttpResponseMessage> SendReleaseAsync(
        int revision,
        bool allowRemovals = false,
        params Guid[] editionIds) =>
        Client.PostAsJsonAsync(
            $"{Path}/releases",
            new { expectedRevision = revision, note = "Reviewed", allowRemovals, editionIds });

    /// <summary>Publishes the draft and returns the release's id.</summary>
    public async Task<Guid> ReleaseAsync(int revision) =>
        (await DataAsync(await SendReleaseAsync(revision))).GetProperty("id").GetGuid();

    public async Task<JsonElement> PublicAsync(string locale)
    {
        using var anonymous = host.CreateClient();
        return await anonymous.GetFromJsonAsync<JsonElement>(
            $"/api/public/v1/brands/{Slug}/catalogue?locale={locale}");
    }

    public static IEnumerable<string?> Slugs(JsonElement catalogue) =>
        catalogue.GetProperty("catalogues").EnumerateArray().Select(item => item.GetProperty("slug").GetString());

    /// <summary>Reads a successful answer's <c>data</c>.</summary>
    public static async Task<JsonElement> DataAsync(HttpResponseMessage response)
    {
        using (response)
        {
            var body = await response.Content.ReadAsStringAsync();
            response.StatusCode.Should().Be(HttpStatusCode.OK, body);
            return JsonDocument.Parse(body).RootElement.GetProperty("data").Clone();
        }
    }

    private string Designs => $"/api/organizations/{Owner.OrganizationId}/design-documents";

    private object Catalogue(string slug, string locale, bool pdf, string[] products)
    {
        if (products.Length == 0) products = ["vest"];
        return new
        {
            schemaVersion = 1,
            kind = "catalogue",
            locale,
            templateId = "catalogue",
            pages = pdf
                ? new object[]
                {
                    new
                    {
                        id = "cover",
                        title = "Cover",
                        width = 210,
                        height = 297,
                        productIds = products,
                        elements = Array.Empty<object>(),
                    },
                }
                : [],
            catalogueSettings = new
            {
                brandId = Brand,
                mediaGroup = "all",
                priceDisplay = new
                {
                    show = true,
                    showCurrency = true,
                    showQuantity = true,
                    showRetail = true,
                    showWholesale = true,
                },
                copyByLocale = new { },
            },
            catalogue = new
            {
                slug,
                description = "",
                isActive = true,
                outputs = new { web = true, pdf },
                web = new
                {
                    theme = "grid",
                    pages = new[]
                    {
                        new { id = "looks", title = "Looks", layout = "grid", isActive = true, productIds = products },
                    },
                },
            },
        };
    }

    private static byte[] Png()
    {
        using var bitmap = new SKBitmap(210, 297);
        bitmap.Erase(SKColors.Beige);
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }
}
