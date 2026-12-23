using System.Net;
using System.Text.Json;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoEvents.Tests.E2E.Wire;

/// <summary>What the page reads when WoD Events, or the token endpoint, refuses or fails a call on the wire.</summary>
public sealed class EventsWireStatusTests
{
    private const int AccessRefusedEventId = 1001;

    private static readonly string Workflow =
        $"/api/organizations/{EventsTestIdentity.Organization}/events-api/api/events/v1/workflow";

    [Theory]
    [InlineData(HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, AppErrorType.Validation, 0)]
    [InlineData(HttpStatusCode.Unauthorized, HttpStatusCode.BadGateway, AppErrorType.ExternalRejected, 1)]
    [InlineData(HttpStatusCode.Forbidden, HttpStatusCode.Forbidden, AppErrorType.Forbidden, 0)]
    [InlineData(HttpStatusCode.NotFound, HttpStatusCode.NotFound, AppErrorType.NotFound, 0)]
    [InlineData(HttpStatusCode.Conflict, HttpStatusCode.Conflict, AppErrorType.Conflict, 0)]
    [InlineData(HttpStatusCode.InternalServerError, HttpStatusCode.ServiceUnavailable, AppErrorType.ExternalUnavailable,
        0)]
    public async Task EventsStatus_ShouldReachThePage_AsItsOwnKind(
        HttpStatusCode upstream, HttpStatusCode answered, AppErrorType code, int warnings)
    {
        var stub = new StubEventsUpstream
        {
            Answer = _ => StubEventsUpstream.Json(upstream, """{"title":"Refused","detail":"the events detail"}"""),
        };

        await AssertAnswerAsync(stub, answered, code, warnings);
    }

    [Theory]
    [InlineData(HttpStatusCode.BadRequest, "invalid_client")]
    [InlineData(HttpStatusCode.Unauthorized, "invalid_client")]
    [InlineData(HttpStatusCode.BadRequest, "invalid_target")]
    [InlineData(HttpStatusCode.InternalServerError, "server_error")]
    public async Task RefusedTokenExchange_ShouldAnswer502_AndNeverReachEvents(HttpStatusCode token, string error)
    {
        var stub = new StubEventsUpstream
        {
            TokenAnswer = () => StubEventsUpstream.Json(token, $$"""{"error":"{{error}}"}"""),
        };

        await AssertAnswerAsync(stub, HttpStatusCode.BadGateway, AppErrorType.ExternalRejected, warnings: 1);

        stub.Requests.Should().BeEmpty();
    }

    [Fact]
    public async Task DeadSessionTokenExchange_ShouldAnswer401_AndNeverReachEvents()
    {
        var stub = new StubEventsUpstream
        {
            TokenAnswer = () => StubEventsUpstream.Json(HttpStatusCode.BadRequest, """{"error":"invalid_grant"}"""),
        };

        await AssertAnswerAsync(stub, HttpStatusCode.Unauthorized, AppErrorType.Unauthorized, warnings: 0);

        stub.Requests.Should().BeEmpty();
    }

    [Fact]
    public async Task UnreachableEvents_ShouldAnswer503()
    {
        var stub = new StubEventsUpstream { Answer = _ => throw new HttpRequestException("connection refused") };

        await AssertAnswerAsync(stub, HttpStatusCode.ServiceUnavailable, AppErrorType.ExternalUnavailable, warnings: 0);
    }

    private static async Task AssertAnswerAsync(
        StubEventsUpstream stub, HttpStatusCode answered, AppErrorType code, int warnings)
    {
        var logs = new CapturedLogs();
        await using var host = stub.CreateHost(logs);
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        using var response = await owner.GetAsync(Workflow);

        response.StatusCode.Should().Be(answered);
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        problem.RootElement.GetProperty("code").GetString().Should().Be(code.ToString());
        logs.WithEventId(AccessRefusedEventId).Should().HaveCount(warnings);
    }
}
