using System.Text;
using OcharoEvents.Application.Preferences.Constants;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Infrastructure.Preferences.Parsers;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Tests.Unit;

/// <summary>A saved value may be as long as WoD Events' own, and the body cap holds every list full.</summary>
public sealed class EventsFiltersLimitsTests
{
    private static readonly EventsFiltersParser Parser = new();

    [Theory]
    [InlineData("cities", "", 200)]
    [InlineData("sources", "", 200)]
    [InlineData("sources", "@", 211)]
    [InlineData("regions", "", 64)]
    [InlineData("kinds", "", 64)]
    [InlineData("stages", "", 64)]
    public void Parse_ShouldAcceptAValueAtItsListsLimit_AndRefuseOneMore(string list, string prefix, int limit)
    {
        var longest = prefix + new string('a', limit - prefix.Length);

        Parse($$"""{ "filters": { "{{list}}": ["{{longest}}"] } }""")
            .Should().BeOfType<Result<EventsFiltersSaveModel>.Success>();
        Parse($$"""{ "filters": { "{{list}}": ["{{longest}}a"] } }""")
            .Should().BeOfType<Result<EventsFiltersSaveModel>.Failure>()
            .Which.Error.Message.Should().StartWith($"filters.{list}[0]").And.Contain($"{limit}");
    }

    [Fact]
    public void Parse_ShouldAcceptEveryListFullAtItsLimit_WithEveryCharacterEscaped()
    {
        var body = FullBody();

        var filters = Parse(body).Should().BeOfType<Result<EventsFiltersSaveModel>.Success>().Which.Value.Filters;

        Encoding.UTF8.GetByteCount(body).Should().BeLessThanOrEqualTo(EventsFiltersConstants.MaxBodyBytes);
        filters.Sources.Should().HaveCount(50).And.OnlyContain(source => source.Length == 211);
        filters.Cities.Should().HaveCount(50).And.OnlyContain(city => city.Length == 200);
    }

    private static Result<EventsFiltersSaveModel> Parse(string body) => Parser.Parse(Encoding.UTF8.GetBytes(body));

    private static string FullBody()
    {
        static string Escape(string value) => string.Concat(value.Select(character => $"\\u{(int)character:x4}"));
        static string List(string prefix, int length) => "[" + string.Join(",", Enumerable.Range(0, 50)
            .Select(index =>
                $"\"{Escape(prefix + index.ToString("D2") + new string('é', length - prefix.Length - 2))}\"")) + "]";

        return $$"""
            { "filters": { "regions": {{List("", 64)}}, "kinds": {{List("", 64)}}, "stages": {{List("", 64)}},
              "cities": {{List("", 200)}}, "sources": {{List("@", 211)}} } }
            """;
    }
}
