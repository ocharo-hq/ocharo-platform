using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OcharoCatalogue.Api.Access;
using OcharoCatalogue.Api.Catalogue.ProductReleases.Mappers;
using OcharoCatalogue.Api.Catalogue.ProductReleases.Requests;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Queries;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Web.Contracts;
using WoD.Sdk.Beta.Be.Web.Contracts.Paging;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoCatalogue.Api.Catalogue.ProductReleases.Controllers;

/// <summary>Exposes the product releases behind the public feed over HTTP; every write needs approval.</summary>
[ApiController]
[Route("api/catalogue/releases")]
public sealed class ProductReleasesController(ISender sender) : ControllerBase
{
    /// <summary>Gets one page of the product releases, newest first.</summary>
    /// <param name="request">The page and its size, at most <see cref="PagingConstants.MaxPageSize"/>.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] PageApiRequest request, CancellationToken ct)
    {
        var page = ProductReleasePageMapper.ToPage(request);
        var result = await sender.SendAsync(new ProductReleaseGetAllQuery { Page = page }, ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<PageDto<ProductReleaseSummary>>.Ok(ProductReleasePageMapper.ToDto(ok.Data, page))),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Gets what publishing the products now would change on the public site.</summary>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet("changes")]
    public async Task<IActionResult> GetChanges(CancellationToken ct)
    {
        var result = await sender.SendAsync(new ProductReleaseChangesGetQuery(), ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<ProductReleaseChanges>.Ok(ok.Data)),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Gets one product release with what it shows, while that is kept.</summary>
    /// <param name="id">The release id.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var result = await sender.SendAsync(new ProductReleaseGetByIdQuery { Id = id }, ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<ProductReleaseDetail>.Ok(ok.Data)),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Publishes the products, prices and collections as they are saved now.</summary>
    /// <param name="request">The reviewed changes and why they are published.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpPost]
    [Authorize(Policy = CatalogueAccess.ApprovePolicy)]
    public async Task<IActionResult> Publish(PublishProductReleaseApiRequest request, CancellationToken ct)
    {
        var result = await sender.SendAsync(request.ToCommand(), ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<ProductReleaseSummary>.Ok(ok.Data)),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Gets what putting an older release back would change on the public site.</summary>
    /// <param name="id">The older release's id.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet("{id:guid}/changes")]
    public async Task<IActionResult> GetChangesById(Guid id, CancellationToken ct)
    {
        var result = await sender.SendAsync(new ProductReleaseChangesGetQuery { Id = id }, ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<ProductReleaseChanges>.Ok(ok.Data)),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Puts an older release back, as a new release that shows the same.</summary>
    /// <param name="id">The older release's id.</param>
    /// <param name="request">The reviewed changes and why it is put back.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpPost("{id:guid}/activate")]
    [Authorize(Policy = CatalogueAccess.ApprovePolicy)]
    public async Task<IActionResult> ActivateById(
        Guid id,
        PublishProductReleaseApiRequest request,
        CancellationToken ct)
    {
        var result = await sender.SendAsync(request.ToCommand(id), ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<ProductReleaseSummary>.Ok(ok.Data)),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Withdraws the live product release; the public feed then shows no product.</summary>
    /// <param name="id">The release id.</param>
    /// <param name="request">Why it is withdrawn.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpPost("{id:guid}/withdraw")]
    [Authorize(Policy = CatalogueAccess.ApprovePolicy)]
    public async Task<IActionResult> Withdraw(
        Guid id,
        WithdrawProductReleaseApiRequest request,
        CancellationToken ct)
    {
        var result = await sender.SendAsync(request.ToCommand(id), ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<ProductReleaseSummary>.Ok(ok.Data)),
            fail => this.ToProblem(fail.Error));
    }
}
