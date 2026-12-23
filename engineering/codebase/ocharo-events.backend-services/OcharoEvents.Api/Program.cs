using OcharoEvents.Api.Configurations;
using WoD.Sdk.Beta.Be.Meta;

// Answer a verb (`migrate` and `config check` are the be sdk's own), or build, configure and serve the host.
return await ServiceHost.RunAsync(
    args,
    builder => builder.Configure(),
    app => app.ConfigureAsync());

/// <summary>Names the host's entry point, so the E2E tests can boot it.</summary>
public partial class Program;
