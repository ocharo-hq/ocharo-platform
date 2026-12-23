using OcharoCatalogue.Application.Catalogue.Designs.Commands;

namespace OcharoCatalogue.Api.Catalogue.Designs.Requests;

/// <summary>Represents the body of a request to restore an archived catalogue design.</summary>
/// <param name="ExpectedRevision">The archived revision the caller restores.</param>
public sealed record RestoreDesignApiRequest(int ExpectedRevision);

/// <summary>Extends <see cref="RestoreDesignApiRequest"/> with its mapping to the restore command.</summary>
public static class RestoreDesignApiRequestExtensions
{
    /// <summary>Maps the request to the command restoring design <paramref name="id"/>.</summary>
    /// <param name="request">The request body.</param>
    /// <param name="id">The design id from the route.</param>
    public static DesignRestoreCommand ToCommand(this RestoreDesignApiRequest request, Guid id)
    {
        return new DesignRestoreCommand { Id = id, ExpectedRevision = request.ExpectedRevision };
    }
}
