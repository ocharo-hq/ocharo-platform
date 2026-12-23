using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Options;
using OcharoCatalogue.Api.Access;
using OcharoCatalogue.Api.Catalogue.Core.Services;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>The person a write is recorded under, from claims another system words.</summary>
public sealed class HttpCatalogueCallerTests
{
    [Fact]
    public void Person_ShouldBeTheSessionsSubjectAndName_WhenSignedIn()
    {
        Caller(("sub", "p-1"), ("name", " Dilnoza "), ("email", "d@example.test")).Should().Be(new CataloguePerson("p-1", "Dilnoza"));
        Caller(("sub", "p-1"), ("email", "d@example.test")).Should().Be(new CataloguePerson("p-1", null));
    }

    [Fact]
    public void Person_ShouldBeNone_WhenNobodyIsNamed()
    {
        Caller().Should().BeNull();
        Caller(("name", "Dilnoza")).Should().BeNull();
        Caller(("sub", new string('p', 256))).Should().BeNull();
        new HttpCatalogueCaller(new HttpContextAccessor(), Options.Create(new CatalogueAccessOptions())).Person.Should().BeNull();
    }

    [Fact]
    public void Name_ShouldFitTheColumn_WhenTheClaimIsLongOrHoldsControls()
    {
        Caller(("sub", "p-1"), ("name", "Dil\0no\nza"))!.Name.Should().Be("Dilnoza");
        Caller(("sub", "p-1"), ("name", new string('a', 300)))!.Name.Should().HaveLength(256);
        Caller(("sub", "p-1"), ("name", new string('a', 255) + "\U0001F455"))!.Name.Should().Be(new string('a', 255));
        Caller(("sub", "p-1"), ("name", " \0 "))!.Name.Should().BeNull();
    }

    private static CataloguePerson? Caller(params (string Type, string Value)[] claims)
    {
        var identity = new ClaimsIdentity(claims.Select(claim => new Claim(claim.Type, claim.Value)), "Test");
        var context = new DefaultHttpContext { User = new ClaimsPrincipal(identity) };
        return new HttpCatalogueCaller(
            new HttpContextAccessor { HttpContext = context },
            Options.Create(new CatalogueAccessOptions())).Person;
    }
}
