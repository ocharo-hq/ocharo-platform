using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Domain.Brand.Enums;
using OcharoBrand.Tests.Support;

namespace OcharoBrand.Tests.Integration;

/// <summary>A local run over an empty database migrates itself at boot and then takes a write.</summary>
public sealed class FirstBootTests
{
    [Fact]
    public async Task Boot_ShouldMigrateAndWriteAnAppearance_WhenTheDatabaseIsEmpty()
    {
        await using var host = BrandHost.Create(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Database"] = await BrandTestDatabase.CreateUnmigratedAsync(),
        });
        // Only a local run applies migrations itself; an empty content root keeps this machine's settings files out.
        var root = Directory.CreateTempSubdirectory("ocharo-brand-first-boot-").FullName;
        await using var local = host.Factory.WithWebHostBuilder(builder => builder.UseEnvironment("Development").UseContentRoot(root));
        using var boot = BrandTestIdentity.Anonymous(local);
        var repository = local.Services.CreateScope().ServiceProvider.GetRequiredService<IAppearanceRepository>();
        var startsAt = new DateTimeOffset(2027, 3, 20, 0, 0, 0, TimeSpan.Zero);

        await repository.CreateAsync(new AppearanceEntity
        {
            Id = "navruz", Revision = 1, StartsAt = startsAt, EndsAt = startsAt.AddDays(1), Status = AppearanceStatus.Cancelled, Json = "{}",
        }, default);

        (await repository.GetByIdAsync("navruz", default))!.Status.Should().Be(AppearanceStatus.Cancelled);
        Directory.Delete(root, recursive: true);
    }
}
