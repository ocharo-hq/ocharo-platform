using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Api.Configurations;
using OcharoCatalogue.Tests.Harness;
using WoD.Sdk.Beta.Be.Meta;

namespace OcharoCatalogue.Tests.BrowserHost;

/// <summary>Serves the Catalogue host behind the test sign-in, for a browser instead of a test client.</summary>
internal static class BrowserHost
{
    private static Task<int> Main(string[] args)
    {
        // Named as the API, so its controllers are found.
        var api = typeof(HostConfiguration).Assembly.GetName().Name;
        Environment.SetEnvironmentVariable("ASPNETCORE_APPLICATIONNAME", api);
        return ServiceHost.RunAsync(
            args,
            builder =>
            {
                builder.WebHost.UseCatalogueSignIn();
                builder.Configure();
                builder.Services.AddScoped<IAuthenticationService, SessionAuthenticationService>();
            },
            app => app.ConfigureAsync());
    }
}
