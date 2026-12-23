using BrandWorkspace.Application.DesignDocuments.Queries;
using BrandWorkspace.Application.Foundation.Models;
using BrandWorkspace.Domain.DesignDocuments.Models;
using BrandWorkspace.Infrastructure.DesignDocuments.Services;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.DesignDocuments.QueryHandlers;

/// <summary>Handles <see cref="DesignDocumentGetAllQuery"/>.</summary>
public sealed class DesignDocumentGetAllQueryHandler(DesignDocumentService service)
    : IQueryHandler<DesignDocumentGetAllQuery, AppResult<ListPage<DesignDocumentSummary>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ListPage<DesignDocumentSummary>>> HandleAsync(
        DesignDocumentGetAllQuery request,
        CancellationToken cancellationToken)
    {
        var documents = await service.GetDocumentsAsync(
            request.Access,
            request.Kind,
            request.SearchText,
            request.IncludeArchived,
            request.Limit,
            request.Offset,
            cancellationToken);
        return AppResult<ListPage<DesignDocumentSummary>>.Ok(documents);
    }
}
