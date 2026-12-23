using System.Collections.Concurrent;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Files.Uploads;
using WoD.Sdk.Beta.Be.Files.Urls;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>A Files tenant over <see cref="TestFiles"/> that reads bytes back, purges files and counts calls.</summary>
public sealed class MeteredFiles(TimeProvider? timeProvider = null) : IFileUploadsBroker, IFileStoreBroker, IFileUrlsBroker
{
    private readonly ConcurrentDictionary<FileId, byte[]> contents = new();
    private readonly ConcurrentDictionary<FileId, bool> purged = new();
    private readonly CallMeter checks = new();
    private readonly CallMeter uploads = new();
    private int links;

    /// <summary>Gets the tenant that holds the files.</summary>
    public TestFiles Tenant { get; } = new();

    /// <summary>Gets how many links were issued.</summary>
    public int Links => links;

    /// <summary>Gets the most checks that ran at once.</summary>
    public int PeakChecks => checks.Peak;

    /// <summary>Gets the most uploads that ran at once.</summary>
    public int PeakUploads => uploads.Peak;

    /// <summary>Gets or sets how long a check and an upload take.</summary>
    public TimeSpan Latency { get; set; }

    /// <summary>Gets or sets whether Files refuses every read as unavailable.</summary>
    public bool Unavailable { get; set; }

    /// <summary>Creates a host over <paramref name="host"/> whose Catalogue stores in this tenant.</summary>
    public WebApplicationFactory<Program> Under(CatalogueHost host, TimeProvider? clock = null)
    {
        return host.Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            Tenant.Register(services);
            services.AddSingleton<IFileUploadsBroker>(this);
            services.AddSingleton<IFileStoreBroker>(this);
            services.AddSingleton<IFileUrlsBroker>(this);
            if (clock is not null)
            {
                services.AddSingleton(clock);
            }
        }));
    }

    /// <summary>Drops a file for good, as Files does once its retention ends.</summary>
    public void Purge(string fileId)
    {
        purged[Parse(fileId)] = true;
    }

    /// <summary>Deletes a file that Files can still restore.</summary>
    public Task DeleteAsync(string fileId)
    {
        return Tenant.DeleteAsync(Parse(fileId));
    }

    public async Task<Result<FileModel>> UploadAsync(Stream content, UploadSpec spec, CancellationToken cancellationToken = default)
    {
        using var call = uploads.Start();
        await Task.Delay(Latency, cancellationToken);
        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, cancellationToken);
        buffer.Position = 0;
        var result = await Tenant.UploadAsync(buffer, spec, cancellationToken);
        if (result is Result<FileModel>.Success { Value: var file })
        {
            contents[file.Id] = buffer.ToArray();
        }

        return result;
    }

    public async Task<Result<FileModel>> GetAsync(FileId id, CancellationToken cancellationToken = default)
    {
        using var call = checks.Start();
        await Task.Delay(Latency, cancellationToken);
        return Refusal(id) is { } error
            ? Result<FileModel>.Fail(error)
            : await Tenant.GetAsync(id, cancellationToken);
    }

    public Task<Result<FileContent>> OpenReadAsync(FileId id, ByteRange? range = null, CancellationToken cancellationToken = default)
    {
        if (Refusal(id) is { } error)
        {
            return Task.FromResult(Result<FileContent>.Fail(error));
        }

        var bytes = contents[id];
        var file = Tenant.Model(id.ToString());
        var served = range is { } part ? bytes[(int)part.From..(int)((part.To + 1) ?? bytes.Length)] : bytes;
        return Task.FromResult(Result<FileContent>.Ok(new FileContent(
            new NetworkLikeStream(served),
            file.ContentType,
            served.Length,
            bytes.Length,
            range)));
    }

    public Task<Result<FileModel>> RestoreAsync(FileId id, CancellationToken cancellationToken = default)
    {
        return Refusal(id) is { } error
            ? Task.FromResult(Result<FileModel>.Fail(error))
            : Tenant.RestoreAsync(id, cancellationToken);
    }

    public Task<Result<SignedFileUrl>> IssueAsync(FileId id, UrlSpec spec, CancellationToken cancellationToken = default)
    {
        if (Refusal(id) is { } error)
        {
            return Task.FromResult(Result<SignedFileUrl>.Fail(error));
        }

        var serial = Interlocked.Increment(ref links);
        var url = new Uri($"{TestFiles.Link(id, spec.Width, spec.Disposition)}&n={serial}");
        var expires = (timeProvider ?? TimeProvider.System).GetUtcNow() + spec.Lifetime;
        return Task.FromResult(Result<SignedFileUrl>.Ok(new SignedFileUrl(url, expires)));
    }

    public Task<Result<FilePage>> ListAsync(FileQuery query, CancellationToken cancellationToken = default)
    {
        return Unavailable
            ? Task.FromResult(Result<FilePage>.Fail(AppError.Of(AppErrorType.ExternalUnavailable, "Files is down.")))
            : Tenant.ListAsync(query, cancellationToken);
    }

    public Task<Result<FileContent>> OpenImageAsync(FileId id, string preset, CancellationToken cancellationToken = default)
    {
        throw new NotSupportedException();
    }

    public Task<Result<FileModel>> UpdateAsync(FileId id, FilePatch patch, CancellationToken cancellationToken = default)
    {
        throw new NotSupportedException();
    }

    public Task<Result<FileModel>> DeleteAsync(FileId id, CancellationToken cancellationToken = default)
    {
        return Tenant.DeleteAsync(id, cancellationToken);
    }

    public Task<Result<Uri>> GetPublicUrlAsync(FileId id, int? width = null, CancellationToken cancellationToken = default)
    {
        throw new NotSupportedException();
    }

    private static FileId Parse(string fileId)
    {
        return FileId.TryParse(fileId, out var id) ? id : throw new ArgumentException("Not a file id.", nameof(fileId));
    }

    private AppError? Refusal(FileId id)
    {
        if (Unavailable)
        {
            return AppError.Of(AppErrorType.ExternalUnavailable, "Files is down.");
        }

        return purged.ContainsKey(id) ? AppError.Of(AppErrorType.FileNotFound, "No such file.") : null;
    }

    /// <summary>Counts the calls that run at once.</summary>
    private sealed class CallMeter
    {
        private readonly Lock gate = new();
        private int running;

        public int Peak { get; private set; }

        public IDisposable Start()
        {
            lock (gate)
            {
                Peak = Math.Max(Peak, ++running);
            }

            return new Call(this);
        }

        private sealed class Call(CallMeter meter) : IDisposable
        {
            public void Dispose()
            {
                lock (meter.gate)
                {
                    meter.running--;
                }
            }
        }
    }

    /// <summary>A response body: read once, forward only.</summary>
    private sealed class NetworkLikeStream(byte[] bytes) : MemoryStream(bytes, false)
    {
        public override bool CanSeek => false;

        public override long Length => throw new NotSupportedException();
    }
}
