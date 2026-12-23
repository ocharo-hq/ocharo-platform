using OcharoCatalogue.Application.Catalogue.Importing.Commands;
using OcharoCatalogue.Application.Catalogue.Importing.Models;

namespace OcharoCatalogue.Api.Catalogue.Importing.Requests;

/// <summary>Represents the body of a request to import the configured workspace folder.</summary>
/// <param name="UpdateExisting">Whether products already stored take the record's current fields.</param>
/// <param name="IncludeReferenceImages">Whether the records' reference images come too.</param>
public sealed record ImportWorkspaceApiRequest(bool UpdateExisting = false, bool IncludeReferenceImages = false);

/// <summary>Extends <see cref="ImportWorkspaceApiRequest"/> with its mapping to the import command.</summary>
public static class ImportWorkspaceApiRequestExtensions
{
    /// <summary>Maps the request to the command importing the folder this host is configured with.</summary>
    /// <param name="request">The request body.</param>
    public static WorkspaceImportCommand ToCommand(this ImportWorkspaceApiRequest request)
    {
        return new WorkspaceImportCommand
        {
            Input = new ImportInput(request.UpdateExisting, request.IncludeReferenceImages),
        };
    }
}
