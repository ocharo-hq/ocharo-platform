using AwesomeAssertions;
using BrandWorkspace.Application.Access.Models;
using BrandWorkspace.Application.Preparation.Models;
using BrandWorkspace.Domain.Commerce.Models;
using BrandWorkspace.Infrastructure.Commerce.Services;
using BrandWorkspace.Infrastructure.Preparation.Services;
using BrandWorkspace.Infrastructure.Sourcing.Services;
using OcharoBrand.Domain.Brand;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using Xunit;

namespace BrandWorkspace.Tests.Unit;

/// <summary>Desk's patterns match a whole value: a line break after it is refused like any character.</summary>
public sealed class AnchoredPatternTests
{
    [Fact]
    public void BrandSlug_ShouldRefuseATrailingLineBreak()
    {
        var validate = () => CommerceRules.Validate(
            new CommerceSnapshot { Slug = "brand\n", Identity = new BrandIdentity { Name = "Brand" } });

        validate.Should().Throw<AppException>().Which.Error.Type.Should().Be(AppErrorType.Validation);
    }

    [Fact]
    public void HashAndCatalogueSlug_ShouldRefuseATrailingLineBreak()
    {
        CommerceRules.Hash(new string('a', 64) + "\n").Should().BeFalse();
        CatalogueDefinition.ValidSlug("season\n").Should().BeFalse();
    }

    [Fact]
    public void ImportKey_ShouldRefuseATrailingLineBreak()
    {
        var key = () => new SourcingValidationService().Key("mill\n");

        key.Should().Throw<AppException>().Which.Error.Type.Should().Be(AppErrorType.Validation);
    }

    [Fact]
    public async Task DraftLanguage_ShouldRefuseATrailingLineBreak()
    {
        // The language is refused before anything is read or stored, so the service needs no collaborator.
        var service = new PreparationService(null!, null!, null!);
        var access = new OrganizationAccess(Guid.NewGuid(), "person", "owner", true, true);
        var input = new DraftInput(Guid.NewGuid(), "Title", "Caption", "uz\n", "Telegram", "", []);

        var save = () => service.SaveDraftAsync(access, null, null, input, CancellationToken.None);

        (await save.Should().ThrowAsync<AppException>()).Which.Error.Type.Should().Be(AppErrorType.Validation);
    }
}
