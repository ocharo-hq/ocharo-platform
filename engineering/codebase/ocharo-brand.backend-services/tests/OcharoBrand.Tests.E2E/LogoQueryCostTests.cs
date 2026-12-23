using System.Collections.Concurrent;
using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using OcharoBrand.Persistence;

namespace OcharoBrand.Tests.E2E;

/// <summary>O7: an upload finds its duplicate by one keyed read; any set of overrides takes one read.</summary>
public sealed class LogoQueryCostTests
{
    [Fact]
    public async Task Upload_ShouldReadTheLogoVersionsOnce_BySlotAndHash()
    {
        var reads = new LogoReads();
        await using var brand = Brand(reads);
        using var owner = await brand.OwnerAsync();
        reads.Clear();

        await SeededBrand.UploadLogoAsync(owner, "on-light", 91);

        reads.Commands.Should().ContainSingle().Which.Should().Contain(".slot = @").And.Contain(".sha256 = @");
    }

    [Fact]
    public async Task AppearanceSave_ShouldReadAllItsOverridesAtOnce()
    {
        var reads = new LogoReads();
        await using var brand = Brand(reads);
        using var owner = await brand.OwnerAsync();
        var overrides = new Dictionary<string, string>
        {
            ["master"] = await SeededBrand.UploadLogoAsync(owner, "master", 93),
            ["on-light"] = await SeededBrand.UploadLogoAsync(owner, "on-light", 94),
            ["on-dark"] = await SeededBrand.UploadLogoAsync(owner, "on-dark", 95),
        };
        var now = brand.Time.GetUtcNow();
        reads.Clear();

        using var saved = await owner.PostAsJsonAsync("/api/brand/appearances",
            new { name = "Navro‘z", startsAt = now.AddDays(1), endsAt = now.AddDays(3), overrides });

        saved.StatusCode.Should().Be(HttpStatusCode.OK);
        reads.Commands.Should().ContainSingle();
    }

    private static SeededBrand Brand(LogoReads reads) =>
        new(services: services => services.ConfigureDbContext<OcharoBrandDbContext>(options => options.AddInterceptors(reads)));

    /// <summary>Keeps the text of every query that reads the logo versions.</summary>
    private sealed class LogoReads : DbCommandInterceptor
    {
        private readonly ConcurrentQueue<string> commands = new();

        public IReadOnlyCollection<string> Commands => commands;

        public void Clear() => commands.Clear();

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            if (command.CommandText.StartsWith("SELECT", StringComparison.Ordinal) && command.CommandText.Contains("FROM brand.logo_versions", StringComparison.Ordinal))
                commands.Enqueue(command.CommandText);
            return ValueTask.FromResult(result);
        }
    }
}
