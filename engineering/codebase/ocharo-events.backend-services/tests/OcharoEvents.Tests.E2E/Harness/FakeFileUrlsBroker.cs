using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Files.Urls;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Tests.Harness;

/// <summary>Stands in for WoD Files: records each request and answers a link on a fake host.</summary>
internal sealed class FakeFileUrlsBroker : IFileUrlsBroker
{
    /// <summary>The content host the fake's links point at.</summary>
    public const string ContentHost = "https://files.example.test/f/";

    /// <summary>Gets every signed-URL request, in order.</summary>
    public List<(FileId Id, UrlSpec Spec)> Issued { get; } = [];

    /// <summary>Gets or sets the failure every request answers instead of a link; none by default.</summary>
    public AppError? Failure { get; set; }

    /// <summary>Gets or sets the exception every request throws, as an unreachable Files does.</summary>
    public Exception? Throws { get; set; }

    /// <summary>Gets the link the fake answers for a file.</summary>
    /// <param name="id">The file.</param>
    /// <returns>The link.</returns>
    public static Uri LinkFor(FileId id) => new($"{ContentHost}{id}?exp=1&sig=test");

    public Task<Result<SignedFileUrl>> IssueAsync(FileId id, UrlSpec spec, CancellationToken cancellationToken = default)
    {
        Issued.Add((id, spec));
        if (Throws is { } exception) throw exception;
        return Task.FromResult(Failure is { } failure
            ? Result<SignedFileUrl>.Fail(failure)
            : Result<SignedFileUrl>.Ok(new SignedFileUrl(LinkFor(id), DateTimeOffset.UtcNow.Add(spec.Lifetime))));
    }

    /// <summary>The route asks for signed links only; a public URL here is a mistake.</summary>
    /// <param name="id">The file.</param>
    /// <param name="width">The width.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Never; the call throws.</returns>
    public Task<Result<Uri>> GetPublicUrlAsync(FileId id, int? width = null, CancellationToken cancellationToken = default) =>
        throw new InvalidOperationException("The event image route never asks for a public URL.");
}
