namespace OcharoCatalogue.Api.Catalogue.Publishing.Leases;

/// <summary>Holds the one turn to check and store a preparation's uploads, until disposal.</summary>
internal sealed class ReleaseUploadLease : IDisposable
{
    private static readonly SemaphoreSlim Turn = new(1, 1);

    private int released;

    private ReleaseUploadLease()
    {
    }

    /// <summary>Waits until no other preparation holds the turn, then takes it.</summary>
    /// <param name="ct">The token that cancels the wait.</param>
    public static async Task<ReleaseUploadLease> AcquireAsync(CancellationToken ct)
    {
        await Turn.WaitAsync(ct);
        return new ReleaseUploadLease();
    }

    /// <inheritdoc />
    public void Dispose()
    {
        if (Interlocked.Exchange(ref released, 1) == 0)
        {
            Turn.Release();
        }
    }
}
