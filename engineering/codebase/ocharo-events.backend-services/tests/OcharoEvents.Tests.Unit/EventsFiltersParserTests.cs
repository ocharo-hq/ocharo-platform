using System.Text;
using OcharoEvents.Application.Preferences.Constants;
using OcharoEvents.Domain.Preferences.Models;
using OcharoEvents.Infrastructure.Preferences.Parsers;
using WoW.Two.Sdk.Beta.Be.Foundation.Errors;
using WoW.Two.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Tests.Unit;

/// <summary>How a save request's body becomes a person's saved Events filters: the five lists are the only keys, a missing
/// list is empty, each value is trimmed, 1 to 64 characters, free of control characters and listed once, a list holds at most
/// 50 values, the body at most 8 KB, and anything else is a validation error naming the field.</summary>
public sealed class EventsFiltersParserTests
{
    private static readonly EventsFiltersParser Parser = new();

    private static Result<EventsFilters> Parse(string body) => Parser.Parse(Encoding.UTF8.GetBytes(body));

    private static EventsFilters Accepted(string body)
    {
        var result = Parse(body);
        result.Should().BeOfType<Result<EventsFilters>.Success>(because: body);
        return ((Result<EventsFilters>.Success)result).Value;
    }

    private static AppError Refused(string body)
    {
        var result = Parse(body);
        result.Should().BeOfType<Result<EventsFilters>.Failure>(because: body.Length > 200 ? body[..200] : body);
        var error = ((Result<EventsFilters>.Failure)result).Error;
        error.Type.Should().Be(AppErrorType.Validation);
        return error;
    }

    private static string List(IEnumerable<string> values) =>
        "[" + string.Join(",", values.Select(value => $"\"{value}\"")) + "]";

    [Fact]
    public void Parse_ShouldCarryEveryList_WhenTheBodyNamesAllFive()
    {
        var filters = Accepted("""
            { "filters": { "regions": ["national", "central-asia"], "kinds": ["festival"], "stages": ["shortlisted", "applying"],
              "cities": ["Tashkent", "Samarkand"], "sources": ["afisha", "curated"] } }
            """);

        filters.Regions.Should().Equal("national", "central-asia");
        filters.Kinds.Should().Equal("festival");
        filters.Stages.Should().Equal("shortlisted", "applying");
        filters.Cities.Should().Equal("Tashkent", "Samarkand");
        filters.Sources.Should().Equal("afisha", "curated");
    }

    [Fact]
    public void Parse_ShouldReadAMissingKeyAsAnEmptyList()
    {
        var filters = Accepted("""{ "filters": { "cities": ["Tashkent"] } }""");

        filters.Cities.Should().Equal("Tashkent");
        filters.Regions.Should().BeEmpty();
        filters.Kinds.Should().BeEmpty();
        filters.Stages.Should().BeEmpty();
        filters.Sources.Should().BeEmpty();
    }

    [Theory]
    [InlineData("""{ "filters": {} }""")]
    [InlineData("""{ "filters": { "regions": [], "kinds": [], "stages": [], "cities": [], "sources": [] } }""")]
    public void Parse_ShouldAcceptAnEmptySet_AsGiven(string body) =>
        Accepted(body).Should().BeEquivalentTo(EventsFilters.Empty);

    [Theory]
    [InlineData("""{ "filters": { "countries": ["UZ"] } }""", "filters.countries")]
    [InlineData("""{ "filters": { "Cities": ["Tashkent"] } }""", "filters.Cities")]
    [InlineData("""{ "filters": {}, "updatedAtUtc": "2026-11-22T00:00:00Z" }""", "updatedAtUtc")]
    [InlineData("""{ "filter": {} }""", "filter")]
    public void Parse_ShouldRefuseAnUnknownKey(string body, string field) =>
        Refused(body).Message.Should().StartWith(field).And.Contain("unknown key");

    [Theory]
    [InlineData("""{ "filters": { "cities": [], "cities": [] } }""", "filters.cities")]
    [InlineData("""{ "filters": {}, "filters": {} }""", "filters")]
    public void Parse_ShouldRefuseARepeatedKey(string body, string field) =>
        Refused(body).Message.Should().StartWith(field).And.Contain("repeated key");

    [Theory]
    [InlineData("""{}""")]
    [InlineData("""{ "filters": null }""")]
    [InlineData("""{ "filters": [] }""")]
    [InlineData("""{ "filters": "cities" }""")]
    [InlineData("""{ "filters": 3 }""")]
    public void Parse_ShouldRefuseFiltersThatAreNoObject(string body) =>
        Refused(body).Message.Should().StartWith("filters");

    [Theory]
    [InlineData("""{ "filters": { "cities": "Tashkent" } }""", "filters.cities")]
    [InlineData("""{ "filters": { "cities": null } }""", "filters.cities")]
    [InlineData("""{ "filters": { "kinds": { "a": 1 } } }""", "filters.kinds")]
    [InlineData("""{ "filters": { "stages": 7 } }""", "filters.stages")]
    [InlineData("""{ "filters": { "sources": ["afisha", 7] } }""", "filters.sources[1]")]
    [InlineData("""{ "filters": { "regions": [null] } }""", "filters.regions[0]")]
    [InlineData("""{ "filters": { "regions": [true] } }""", "filters.regions[0]")]
    [InlineData("""{ "filters": { "cities": [["Tashkent"]] } }""", "filters.cities[0]")]
    public void Parse_ShouldRefuseAWrongType(string body, string field) =>
        Refused(body).Message.Should().StartWith(field);

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("not json")]
    [InlineData("""{ "filters": { "cities": ["Tashkent"] }""")]
    [InlineData("""{ "filters": { "cities": ["Tashkent"], } }""")]
    [InlineData("""[]""")]
    [InlineData("""null""")]
    [InlineData(""""Tashkent"""")]
    [InlineData("""{ "filters": { "cities": [[[[[["x"]]]]]] } }""")]
    public void Parse_ShouldRefuseABodyThatIsNoFiltersObject(string body) =>
        Refused(body).Message.Should().StartWith("body");

    [Fact]
    public void Parse_ShouldAcceptFiftyValues_AndRefuseFiftyOne()
    {
        var fifty = Enumerable.Range(0, EventsFiltersConstants.MaxValuesPerList).Select(index => $"city-{index}").ToList();

        Accepted($$"""{ "filters": { "cities": {{List(fifty)}} } }""").Cities.Should().Equal(fifty);
        Refused($$"""{ "filters": { "cities": {{List(fifty.Append("city-50"))}} } }""")
            .Message.Should().StartWith("filters.cities").And.Contain("50");
    }

    [Fact]
    public void Parse_ShouldCountTheValuesReceived_NotTheDistinctOnes()
    {
        var repeated = Enumerable.Repeat("Tashkent", EventsFiltersConstants.MaxValuesPerList + 1);

        Refused($$"""{ "filters": { "cities": {{List(repeated)}} } }""").Message.Should().StartWith("filters.cities");
    }

    [Fact]
    public void Parse_ShouldAcceptSixtyFourCharacters_AndRefuseSixtyFive()
    {
        var sixtyFour = new string('a', EventsFiltersConstants.MaxValueLength);

        Accepted($$"""{ "filters": { "sources": ["{{sixtyFour}}"] } }""").Sources.Should().Equal(sixtyFour);
        Refused($$"""{ "filters": { "sources": ["{{sixtyFour}}a"] } }""").Message.Should().StartWith("filters.sources[0]");
    }

    [Fact]
    public void Parse_ShouldMeasureTheLengthAfterTrimming()
    {
        var sixtyFour = new string('a', EventsFiltersConstants.MaxValueLength);

        Accepted($$"""{ "filters": { "sources": ["  {{sixtyFour}}  "] } }""").Sources.Should().Equal(sixtyFour);
    }

    [Theory]
    [InlineData("")]
    [InlineData(" ")]
    [InlineData(" \\t\\n ")]
    public void Parse_ShouldRefuseAnEmptyValue_WhenItIsOnlyWhitespace(string value) =>
        Refused($$"""{ "filters": { "cities": ["Tashkent", "{{value}}"] } }""").Message.Should().StartWith("filters.cities[1]");

    [Theory]
    [InlineData("Tash\\u0001kent")]
    [InlineData("Tash\\nkent")]
    [InlineData("Tash\\tkent")]
    [InlineData("Tash\\u0000kent")]
    [InlineData("Tash\\u007fkent")]
    [InlineData("Tash\\u0085kent")]
    [InlineData("\\u0001")]
    public void Parse_ShouldRefuseAControlCharacter(string escaped) =>
        Refused($$"""{ "filters": { "cities": ["{{escaped}}"] } }""").Message
            .Should().StartWith("filters.cities[0]").And.Contain("control");

    [Fact]
    public void Parse_ShouldAcceptAControlCharacterThatTrimmingRemoves()
    {
        Accepted("""{ "filters": { "cities": ["\tTashkent\n"] } }""").Cities.Should().Equal("Tashkent");
    }

    [Fact]
    public void Parse_ShouldRefuseALoneSurrogate_NotThrow() =>
        Refused("""{ "filters": { "cities": ["a\ud800b"] } }""").Message.Should().StartWith("body");

    [Fact]
    public void Parse_ShouldDropDuplicates_KeepingTheFirstInOrder()
    {
        var filters = Accepted("""
            { "filters": { "cities": ["Samarkand", "Tashkent", "Samarkand", " Tashkent ", "Bukhara", "Tashkent"] } }
            """);

        filters.Cities.Should().Equal("Samarkand", "Tashkent", "Bukhara");
    }

    [Fact]
    public void Parse_ShouldTreatCaseAsDifferent_WhenDroppingDuplicates() =>
        Accepted("""{ "filters": { "cities": ["Tashkent", "tashkent"] } }""").Cities.Should().Equal("Tashkent", "tashkent");

    [Fact]
    public void Parse_ShouldTrimEachValue_AndKeepInnerSpaces() =>
        Accepted("""{ "filters": { "cities": ["  Nukus  ", " Khiva ", "Ferghana Valley"] } }""")
            .Cities.Should().Equal("Nukus", "Khiva", "Ferghana Valley");

    [Fact]
    public void Parse_ShouldKeepNonLatinValuesAsTheyAre() =>
        Accepted("""{ "filters": { "cities": ["Ташкент", "Samarqand — old city"] } }""")
            .Cities.Should().Equal("Ташкент", "Samarqand — old city");

    [Fact]
    public void Parse_ShouldAcceptABodyOfExactlyTheLimit_AndRefuseOneByteMore()
    {
        const string Prefix = """{ "filters": { "cities": ["Tashkent"] } }""";
        var atLimit = Prefix + new string(' ', EventsFiltersConstants.MaxBodyBytes - Prefix.Length);

        atLimit.Length.Should().Be(EventsFiltersConstants.MaxBodyBytes);
        Accepted(atLimit).Cities.Should().Equal("Tashkent");
        Refused(atLimit + " ").Message.Should().StartWith("body").And.Contain("8192");
    }

    [Fact]
    public void Parse_ShouldRefuseABodyOverTheLimit_BeforeReadingIt()
    {
        var huge = new string('x', EventsFiltersConstants.MaxBodyBytes * 4);

        Refused($$"""{ "filters": { "cities": ["{{huge}}"] } }""").Message.Should().StartWith("body");
    }

    [Fact]
    public void Parse_ShouldNotRepeatALongUnknownKeyInFull()
    {
        var key = new string('k', 500);

        Refused($$"""{ "filters": { "{{key}}": [] } }""").Message.Length.Should().BeLessThan(100);
    }

    [Fact]
    public void Parse_ShouldAcceptABodyWithAByteOrderMark()
    {
        var body = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes("""{ "filters": { "kinds": ["fair"] } }""")).ToArray();

        var result = Parser.Parse(body);

        (result is Result<EventsFilters>.Success { Value.Kinds: ["fair"] }).Should().BeTrue();
    }
}
