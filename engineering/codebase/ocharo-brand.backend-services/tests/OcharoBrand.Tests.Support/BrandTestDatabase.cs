using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using OcharoBrand.Persistence;
using Testcontainers.PostgreSql;
using WoD.Sdk.Beta.Be.Caching.Postgres;
using WoD.Sdk.Beta.Be.Data.Abstractions;
using WoD.Sdk.Beta.Be.Data.EntityFrameworkCore;
using WoD.Sdk.Beta.Be.Data.Migrations.Bespoke;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Tests.Support;

/// <summary>One PostgreSQL container per test run, and a fresh product database per test, copied from a template that
/// already holds Brand's <c>brand</c> set and its session cache, as the deploy's migrate step leaves them.</summary>
/// <remarks>A test host must claim the schemas as <see cref="OwnerInstance"/>, the instance the template applied them under.
/// Testcontainers' reaper removes the container when the test process ends.</remarks>
public static class BrandTestDatabase
{
    /// <summary>The <c>Migrations:OwnerInstance</c> every test host and the template use.</summary>
    public const string OwnerInstance = "ocharo-brand@test";

    private const string Template = "brand_template";
    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static PostgreSqlContainer? _container;

    /// <summary>Creates an empty product database from the template and returns its connection string.</summary>
    public static Task<string> CreateAsync() => CreateAsync(Template);

    /// <summary>Creates a database with no schema at all, as a first local run or a migration test finds it.</summary>
    public static Task<string> CreateUnmigratedAsync() => CreateAsync("template0");

    private static async Task<string> CreateAsync(string template)
    {
        var admin = await EnsureTemplateAsync();
        var name = "brand_" + Guid.NewGuid().ToString("N");
        await using (var connection = new NpgsqlConnection(admin))
        {
            await connection.OpenAsync();
            await using var create = new NpgsqlCommand($"CREATE DATABASE {name} TEMPLATE {template}", connection);
            await create.ExecuteNonQueryAsync();
        }

        return new NpgsqlConnectionStringBuilder(admin) { Database = name }.ConnectionString;
    }

    /// <summary>Registers Brand's set and its session cache's as the host does, for a test that applies them without a host.</summary>
    public static IServiceCollection AddBrandSets(this IServiceCollection services, string connectionString)
    {
        var dataSource = NpgsqlDataSource.Create(connectionString);
        services.AddSingleton<IConfiguration>(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [MigrationConstants.OwnerInstanceConfigurationKey] = OwnerInstance })
            .Build());
        services.AddSingleton(dataSource);
        services.AddKeyedSingleton<IDbConnectionFactory>(BrandDatabaseConstants.MigrationSetName, (_, _) => new DataSourceConnectionFactory(dataSource));
        services.AddKeyedSingleton(BrandDatabaseConstants.MigrationSetName, (_, _) => new DatabaseSettings { ConnectionString = connectionString });
        services.AddDatabaseBespokeMigrationSet(
            BrandDatabaseConstants.MigrationSetName,
            _ => new EmbeddedResourceMigrationBroker(typeof(OcharoBrandDbContext).Assembly, BrandDatabaseConstants.MigrationResourcePrefix),
            migration =>
            {
                migration.SchemaName = BrandDatabaseConstants.Schema;
                migration.SchemaOwner = "product";
                migration.AdvisoryLockId = BrandDatabaseConstants.AdvisoryLockId;
                migration.Release = "0.0.0";
            });
        services.AddPostgresDistributedCache(options =>
        {
            options.ConnectionString = connectionString;
            options.Schema = BrandDatabaseConstants.CacheSchema;
        });
        return services;
    }

    /// <summary>Brings an existing database to what a deployed Brand finds: its <c>brand</c> set and its session cache.</summary>
    /// <remarks>Idempotent: a rerun applies nothing.</remarks>
    public static async Task PrepareAsync(string connectionString)
    {
        await using var provider = new ServiceCollection().AddLogging().AddBrandSets(connectionString).BuildServiceProvider();
        var applied = await provider.ApplyMigrationSetsAsync("test");
        if (applied.IsFailure(out var error, out _))
            throw new InvalidOperationException($"The test database did not migrate: {error.Message}");
    }

    private static async Task<string> EnsureTemplateAsync()
    {
        await Gate.WaitAsync();
        try
        {
            if (_container is not null) return _container.GetConnectionString();

            var container = new PostgreSqlBuilder().WithImage("postgres:18-alpine").Build();
            await container.StartAsync();
            var admin = container.GetConnectionString();
            await using (var connection = new NpgsqlConnection(admin))
            {
                await connection.OpenAsync();
                await using var create = new NpgsqlCommand($"CREATE DATABASE {Template}", connection);
                await create.ExecuteNonQueryAsync();
            }

            await PrepareAsync(new NpgsqlConnectionStringBuilder(admin) { Database = Template, Pooling = false }.ConnectionString);
            NpgsqlConnection.ClearAllPools();
            _container = container;
            return admin;
        }
        finally
        {
            Gate.Release();
        }
    }
}
