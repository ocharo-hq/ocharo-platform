using System.Text.Json;
using System.Text.Json.Nodes;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Validators;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>The rules a design snapshot keeps, and what is read out of one that keeps them.</summary>
public sealed class CatalogueDesignValidatorTests
{
    private const string Hash = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    [Theory]
    [InlineData("\"3\"")]
    [InlineData("0")]
    [InlineData("1.5")]
    [InlineData("null")]
    [InlineData("99999999999")]
    public void Validate_ShouldRefuse_WhenAPageRevisionIsNoWholeNumber(string revision)
    {
        var snapshot = Snapshot();
        snapshot["pages"]![0]!["catalogueSource"] = new JsonObject
        {
            ["productId"] = "nimcha-v01",
            ["productRevision"] = JsonNode.Parse(revision),
        };

        var validate = () => Validate(snapshot);

        validate.Should().Throw<AppException>().Which.Error.Type.Should().Be(AppErrorType.Validation);
    }

    [Theory]
    [InlineData("\"3\"")]
    [InlineData("-1")]
    public void Validate_ShouldRefuse_WhenRevisionEvidenceIsNoWholeNumber(string revision)
    {
        var snapshot = Snapshot();
        snapshot["productRevisions"] = new JsonObject { ["nimcha-v01"] = JsonNode.Parse(revision) };

        var validate = () => Validate(snapshot);

        validate.Should().Throw<AppException>().Which.Error.Type.Should().Be(AppErrorType.Validation);
    }

    [Fact]
    public void References_ShouldNameEveryProductAndImageOnce_WhenSeveralPlacesUseThem()
    {
        var snapshot = Snapshot();
        snapshot["pages"]![0]!["catalogueSource"] = new JsonObject { ["productId"] = "nimcha-v02", ["productRevision"] = 3 };
        snapshot["pages"]![0]!["elements"] = new JsonArray(Photo("one", "nimcha-v01"), Photo("two", "nimcha-v03"));

        var valid = Validate(snapshot);

        DesignReferenceMapper.ToProductIds(valid).Should().BeEquivalentTo("nimcha-v01", "nimcha-v02", "nimcha-v03");
        DesignReferenceMapper.ToImageHashes(valid).Should().Equal(Hash);
        CatalogueDefinitionMapper.ToDefinition(valid).Slug.Should().Be("spring");
    }

    private static JsonElement Validate(JsonNode snapshot)
    {
        var input = new CatalogueDesignInput("Spring", JsonSerializer.SerializeToElement(snapshot));
        return CatalogueDesignValidator.Validate(input);
    }

    private static JsonObject Photo(string id, string productId)
    {
        return new JsonObject
        {
            ["id"] = id,
            ["label"] = "Photo",
            ["type"] = "image",
            ["x"] = 0,
            ["y"] = 0,
            ["width"] = 100,
            ["height"] = 100,
            ["src"] = $"/api/catalogue/media/{Hash}",
            ["productId"] = productId,
        };
    }

    private static JsonNode Snapshot()
    {
        return JsonNode.Parse("""
            {
              "schemaVersion": 1, "kind": "catalogue", "templateId": "blank", "locale": "en",
              "catalogue": {
                "slug": "spring", "description": "", "isActive": true,
                "outputs": { "web": true, "pdf": true },
                "web": {
                  "theme": "grid",
                  "pages": [
                    { "id": "one", "title": "Vests", "layout": "grid", "isActive": true, "productIds": ["nimcha-v01"] }
                  ]
                }
              },
              "pages": [
                { "id": "cover", "title": "Cover", "width": 210, "height": 297, "background": "#ffffff", "elements": [] }
              ]
            }
            """)!;
    }
}
