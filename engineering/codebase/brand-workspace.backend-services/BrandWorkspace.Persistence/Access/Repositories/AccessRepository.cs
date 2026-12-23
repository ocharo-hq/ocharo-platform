using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using BrandWorkspace.Application.Access.Models;
using BrandWorkspace.Application.Access.Repositories;
using Dapper;
using Npgsql;
using WoD.Sdk.Beta.Be.Data.Abstractions;

namespace BrandWorkspace.Persistence.Access.Repositories;

/// <summary>Accesses Desk's organizations and its projection of the people Identity signed in.</summary>
public sealed class AccessRepository(IDbConnectionFactory connectionFactory) : IAccessRepository
{
    /// <summary>Holds the width of the projected person and organization name columns.</summary>
    private const int MaximumNameLength = 120;

    /// <summary>Holds the width of the projected email column.</summary>
    private const int MaximumEmailLength = 256;

    private readonly ConcurrentDictionary<string, (string Name, string? Email)> projected = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<Guid, string> projectedOrganizations = new();

    public async Task<string?> FindPersonAsync(string idOrEmail, CancellationToken token)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(idOrEmail);
        // The id match ranks first; an email that two projected people carry names neither.
        const string sql =
            """
            SELECT id AS "Id", id=@actor AS "IsId" FROM access.users
            WHERE id=@actor OR lower("Email")=lower(@actor)
            ORDER BY "IsId" DESC, id LIMIT 2
            """;
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        var matches = (await connection.QueryAsync<PersonMatch>(
            new CommandDefinition(sql, new { actor = idOrEmail.Trim() }, cancellationToken: token))).ToList();
        return matches switch
        {
            [{ IsId: true } match, ..] => match.Id,
            [var only] => only.Id,
            _ => null,
        };
    }

    public async Task<Organization?> FindOrganizationAsync(Guid organizationId, string role, CancellationToken token)
    {
        const string sql = "SELECT name,slug FROM access.organizations WHERE id=@organizationId";
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        OrganizationRow? row = await connection.QueryFirstOrDefaultAsync<OrganizationRow>(
            new CommandDefinition(sql, new { organizationId }, cancellationToken: token));
        return row is null ? null : new Organization(organizationId, row.Name, row.Slug, role);
    }

    public async Task ProjectUserAsync(string userId, string? displayName, string? email, CancellationToken token)
    {
        var name = Truncate(
            string.IsNullOrWhiteSpace(displayName) ? email ?? string.Empty : displayName.Trim(),
            MaximumNameLength);
        var carriesEmail = !string.IsNullOrWhiteSpace(email);
        // An email wider than its column is stored as none, never cut into another address.
        var address = carriesEmail && email!.Length <= MaximumEmailLength ? email : null;
        if (projected.TryGetValue(userId, out var known) && known == (name, email)) return;
        // A new person gets the row authored records reference; a known one follows the name and any email carried.
        const string sql =
            """
            INSERT INTO access.users(
                id,"DisplayName","Email","IsActive","EmailConfirmed","PhoneNumberConfirmed","TwoFactorEnabled",
                "LockoutEnabled","AccessFailedCount")
            VALUES (@userId,@name,@address,true,false,false,false,false,0)
            ON CONFLICT (id) DO UPDATE SET "DisplayName"=EXCLUDED."DisplayName",
                "Email"=CASE WHEN @carriesEmail THEN EXCLUDED."Email" ELSE access.users."Email" END
            WHERE access.users."DisplayName" IS DISTINCT FROM EXCLUDED."DisplayName"
                OR (@carriesEmail AND access.users."Email" IS DISTINCT FROM EXCLUDED."Email")
            """;
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        await connection.ExecuteAsync(
            new CommandDefinition(sql, new { userId, name, address, carriesEmail }, cancellationToken: token));
        projected[userId] = (name, email);
    }

    public async Task ProjectOrganizationAsync(Guid organizationId, string? name, string? slug, CancellationToken token)
    {
        var named = !string.IsNullOrWhiteSpace(name);
        var label = Truncate(named ? name!.Trim() : "Organization", MaximumNameLength);
        if (projectedOrganizations.TryGetValue(organizationId, out var known) && known == label) return;
        // A new organization gets the row its records' foreign keys need; a named one follows Identity's name. A slug
        // the token lacks, or one another organization holds, falls back to one derived from the id.
        var fallbackSlug = "org-" + organizationId.ToString("N")[..12];
        var candidate = slug is { Length: >= 1 and <= 64 } && Regex.IsMatch(slug, @"^[a-z0-9]+(-[a-z0-9]+)*\z")
            ? slug
            : fallbackSlug;
        try
        {
            await InsertOrganizationAsync(organizationId, label, candidate, named, token);
        }
        catch (PostgresException exception)
            when (exception.SqlState == PostgresErrorCodes.UniqueViolation && candidate != fallbackSlug)
        {
            await InsertOrganizationAsync(organizationId, label, fallbackSlug, named, token);
        }
        projectedOrganizations[organizationId] = label;
    }

    private async Task InsertOrganizationAsync(
        Guid organizationId,
        string name,
        string slug,
        bool named,
        CancellationToken token)
    {
        const string sql =
            """
            INSERT INTO access.organizations(id,name,slug) VALUES (@organizationId,@name,@slug)
            ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name
            WHERE @named AND access.organizations.name IS DISTINCT FROM EXCLUDED.name
            """;
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        await connection.ExecuteAsync(
            new CommandDefinition(sql, new { organizationId, name, slug, named }, cancellationToken: token));
    }

    /// <summary>Cuts a value to a column's width, never inside a surrogate pair, which PostgreSQL refuses.</summary>
    private static string Truncate(string value, int maximum)
    {
        if (value.Length <= maximum) return value;
        return value[..(char.IsHighSurrogate(value[maximum - 1]) ? maximum - 1 : maximum)];
    }

    /// <summary>A projected person an actor names, and whether the actor is their Identity user id.</summary>
    private sealed class PersonMatch
    {
        public string Id { get; init; } = string.Empty;
        public bool IsId { get; init; }
    }

    /// <summary>An organization's stored name and slug.</summary>
    private sealed class OrganizationRow
    {
        public string Name { get; init; } = string.Empty;
        public string Slug { get; init; } = string.Empty;
    }
}
