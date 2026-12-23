using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Infrastructure.Brand.Validators;

namespace OcharoBrand.Tests.Unit;

/// <summary>Every limit on what an operator types: the last accepted length and the first refused one.</summary>
public sealed class BrandCommandValidatorTests
{
    private static readonly DateTimeOffset Start = new(2027, 3, 20, 0, 0, 0, TimeSpan.Zero);

    private static readonly BrandIdentity Identity = new() { Name = "Ocharo" };

    private static readonly AppearanceSaveCommand Appearance = new()
    {
        Name = "Navro‘z", StartsAt = Start, EndsAt = Start.AddDays(2), AccentHex = "#1f7a4d", Overrides = new Dictionary<string, string>(),
    };

    public static TheoryData<string, int, Func<string, BrandIdentity>> IdentityTexts => new()
    {
        { "name", 60, text => Identity with { Name = text } },
        { "spelling rule", 1000, text => Identity with { SpellingRule = text } },
        { "descriptor", 200, text => Identity with { Descriptor = new LocalizedText(text, null, null) } },
        { "tagline", 200, text => Identity with { Tagline = new LocalizedText(null, text, null) } },
        { "location", 200, text => Identity with { Location = new LocalizedText(null, null, text) } },
        { "voice notes", 2000, text => Identity with { VoiceNotes = text } },
        { "display font", 80, text => Identity with { Typography = new BrandTypography(text, "Arial", null) } },
        { "body font", 80, text => Identity with { Typography = new BrandTypography("Georgia", text, null) } },
        { "font notes", 500, text => Identity with { Typography = new BrandTypography("Georgia", "Arial", text) } },
        { "colour key", 40, text => Identity with { Palette = [new BrandColor(text, "Ink", "#112233", "text")] } },
        { "colour name", 60, text => Identity with { Palette = [new BrandColor("ink", text, "#112233", "text")] } },
        { "colour role", 40, text => Identity with { Palette = [new BrandColor("ink", "Ink", "#112233", text)] } },
        { "link key", 40, text => Identity with { Links = [new BrandLink(text, "Site", null, "https://ocharo.example/")] } },
        { "link label", 60, text => Identity with { Links = [new BrandLink("site", text, null, "https://ocharo.example/")] } },
        { "link handle", 80, text => Identity with { Links = [new BrandLink("site", "Site", text, "https://ocharo.example/")] } },
    };

    [Theory]
    [MemberData(nameof(IdentityTexts))]
    public void Identity_ShouldAcceptTheLimitAndRefuseOneMore(string field, int limit, Func<string, BrandIdentity> with)
    {
        IsValid(with(new string('a', limit) + "  ")).Should().BeTrue(field);
        IsValid(with(new string('a', limit + 1))).Should().BeFalse(field);
    }

    [Theory]
    [InlineData("Georgia", true)]
    [InlineData("Cormorant Garamond", true)]
    [InlineData("PT Sans-Narrow 2", true)]
    [InlineData("", true)]
    [InlineData("Cormorant Garamond, Georgia", false)]
    [InlineData("\"Inter\"", false)]
    [InlineData("x;}*{display:none}", false)]
    [InlineData("Inter\nArial", false)]
    public void Font_ShouldBeOneFamilyName(string font, bool valid)
    {
        IsValid(Identity with { Typography = new BrandTypography(font, "Arial", null) }).Should().Be(valid);
    }

    [Theory]
    [InlineData("ink", "#112233", "INK ", "#445566", false)]
    [InlineData("ink", "#112233", "paper", "#445566", true)]
    [InlineData("ink", "red", "paper", "#445566", false)]
    [InlineData("ink", "#112233\n", "paper", "#445566", false)]
    [InlineData("i nk", "#112233", "paper", "#445566", false)]
    public void Palette_ShouldHoldUniqueKeysAndHexColours(string firstKey, string firstHex, string secondKey, string secondHex, bool valid)
    {
        IsValid(Identity with { Palette = [new BrandColor(firstKey, "A", firstHex, "text"), new BrandColor(secondKey, "B", secondHex, "text")] }).Should().Be(valid);
    }

    [Theory]
    [InlineData("https://ocharo.example/", true)]
    [InlineData("tel:+000", true)]
    [InlineData("mailto:hello@ocharo.example", true)]
    [InlineData("http://ocharo.example/", false)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("ocharo", false)]
    public void Link_ShouldNeedASafeAddress(string url, bool valid)
    {
        IsValid(Identity with { Links = [new BrandLink("site", "Site", null, url)] }).Should().Be(valid);
    }

    public static TheoryData<string, AppearanceSaveCommand, bool> Appearances => new()
    {
        { "as it is", Appearance, true },
        { "blank name", Appearance with { Name = " " }, false },
        { "no name", Appearance with { Name = null }, false },
        { "longest name", Appearance with { Name = new string('a', 120) }, true },
        { "name too long", Appearance with { Name = new string('a', 121) }, false },
        { "ends as it starts", Appearance with { EndsAt = Start }, false },
        { "92 days", Appearance with { EndsAt = Start.AddDays(92) }, true },
        { "over 92 days", Appearance with { EndsAt = Start.AddDays(92).AddSeconds(1) }, false },
        { "no colour name", Appearance with { AccentHex = "green" }, false },
        { "nothing to show", Appearance with { AccentHex = null }, false },
        { "blank override only", Appearance with { AccentHex = null, Overrides = new Dictionary<string, string> { ["master"] = " " } }, false },
        { "override only", Appearance with { AccentHex = null, Overrides = new Dictionary<string, string> { ["master"] = "v1" } }, true },
        { "label without link", Appearance with { LinkLabel = "Open" }, false },
        { "link without label", Appearance with { LinkUrl = "https://ocharo.example/" }, false },
        { "whole link", Appearance with { LinkLabel = "Open", LinkUrl = "https://ocharo.example/" }, true },
        { "plain http link", Appearance with { LinkLabel = "Open", LinkUrl = "http://ocharo.example/" }, false },
        { "label too long", Appearance with { LinkLabel = new string('a', 61), LinkUrl = "https://ocharo.example/" }, false },
        { "longest note", Appearance with { Note = new string('a', 500) }, true },
        { "note too long", Appearance with { Note = new string('a', 501) }, false },
        { "edit without revision", Appearance with { Id = "a1" }, false },
        { "edit with revision", Appearance with { Id = "a1", ExpectedRevision = 3 }, true },
    };

    [Theory]
    [MemberData(nameof(Appearances))]
    public void Appearance_ShouldKeepItsRules(string rule, AppearanceSaveCommand command, bool valid)
    {
        new AppearanceSaveCommandValidator().Validate(command).IsValid.Should().Be(valid, rule);
    }

    [Theory]
    [InlineData(500, true)]
    [InlineData(501, false)]
    public void ReleaseNote_ShouldBeLimited(int length, bool valid)
    {
        new ReleasePublishCommandValidator().Validate(new ReleasePublishCommand { ExpectedRevision = 1, Note = new string('a', length) }).IsValid.Should().Be(valid);
    }

    [Theory]
    [InlineData("master", true)]
    [InlineData("banner", false)]
    public void Upload_ShouldNeedAKnownSlot(string slot, bool valid)
    {
        new LogoUploadCommandValidator().Validate(new LogoUploadCommand { Slot = slot, Bytes = [1], FileName = "logo.png" }).IsValid.Should().Be(valid);
    }

    private static bool IsValid(BrandIdentity identity) =>
        new IdentitySaveCommandValidator().Validate(new IdentitySaveCommand { ExpectedRevision = 1, Identity = identity }).IsValid;
}
