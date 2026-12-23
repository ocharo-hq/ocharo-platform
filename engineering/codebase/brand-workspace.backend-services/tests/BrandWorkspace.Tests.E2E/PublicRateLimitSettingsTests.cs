using AwesomeAssertions;
using BrandWorkspace.Api.Configurations;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using WoD.Sdk.Beta.Be.Foundation.Configuration.ConfigCheck;
using WoD.Sdk.Beta.Be.Web.RateLimit;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>A target may change one part of the public limit, and never to one that refuses every request.</summary>
public sealed class PublicRateLimitSettingsTests(PreparationDatabaseFixture fixture)
    : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task OnlyAWindow_ShouldKeepSixHundredRequests()
    {
        await using var factory = ConfiguredDeskHost.Create(
            fixture.ConnectionString,
            new() { ["RateLimits:Policies:public:Window"] = "00:02:00" });

        var policy = factory.Services.GetRequiredService<IOptions<RateLimitSettings>>().Value.Policies["public"];

        policy.PermitLimit.Should().Be(600);
        policy.Window.Should().Be(TimeSpan.FromMinutes(2));
    }

    [Theory]
    [InlineData("PermitLimit", "0")]
    [InlineData("PermitLimit", "-1")]
    [InlineData("Window", "00:00:00")]
    public async Task Startup_ShouldRefuseALimitThatServesNothing(string part, string value)
    {
        await using var factory = ConfiguredDeskHost.Create(
            fixture.ConnectionString,
            new() { [$"RateLimits:Policies:public:{part}"] = value });

        var start = () => factory.CreateClient();

        start.Should().Throw<Exception>().Where(failure => failure.ToString().Contains("RateLimits:Policies"));
    }

    [Fact]
    public async Task ConfigCheck_ShouldRefuseALimitOfZero()
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ApplicationName = DeskTestHost.ApplicationName,
            EnvironmentName = Environments.Development,
        });
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>(DeskTestHost.IdentityClientSettings)
        {
            ["ConnectionStrings:Database"] = fixture.ConnectionString,
            ["RateLimits:Policies:public:PermitLimit"] = "0",
        });
        builder.Configure();
        await using var app = builder.Build();
        using var output = new StringWriter();
        using var error = new StringWriter();

        var exit = await ConfigCheckCommand.RunAsync(
            app.Services,
            "brand-workspace",
            [ConfigCheckCommand.Name, ConfigCheckCommand.CheckVerb],
            output,
            error);

        exit.Should().NotBe(0, output.ToString() + error);
        (output.ToString() + error).Should().Contain("RateLimit");
    }
}
