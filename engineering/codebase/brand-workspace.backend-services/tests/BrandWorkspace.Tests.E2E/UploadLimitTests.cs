using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>A body of unknown length over a route's limit is refused as too large, not as malformed.</summary>
public sealed class UploadLimitTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task Upload_ShouldAnswer413_WhenAChunkedBodyPassesTheRouteLimit()
    {
        var owner = await fixture.CreateOwnerAsync();
        // Kestrel, because only a real server holds a body of unknown length to the route's limit.
        await using var factory = ConfiguredDeskHost.Create(fixture.ConnectionString);
        factory.UseKestrel(0);
        factory.StartServer();
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(DeskTestHost.PersonHeader, owner.UserId);
        // As the ingress on loopback forwards it: the sign-in routes take HTTPS only.
        client.DefaultRequestHeaders.Add("X-Forwarded-Proto", "https");
        using var form = new MultipartFormDataContent();
        // Each part stays under the per-file limit of 5 MiB; together they pass the route's 6 MiB.
        form.Add(new ByteArrayContent(new byte[3_200_000]), "file", "first.png");
        form.Add(new ByteArrayContent(new byte[3_200_000]), "file", "second.png");
        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"/api/organizations/{owner.OrganizationId}/media") { Content = form };
        request.Headers.TransferEncodingChunked = true;

        using var response = await client.SendAsync(request);

        response.StatusCode.Should()
            .Be(HttpStatusCode.RequestEntityTooLarge, await response.Content.ReadAsStringAsync());
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString()
            .Should().Be("The upload request is too large.");
    }
}
