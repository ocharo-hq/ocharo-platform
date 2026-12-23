using AwesomeAssertions;
using OcharoTrends.Domain.Trends.Models;
using Xunit;

namespace OcharoTrends.Tests.Unit;

public sealed class ReviewTests
{
    [Theory]
    [InlineData("unreviewed", 0, true)]
    [InlineData("useful", 4000, true)]
    [InlineData("skipped", 4001, false)]
    [InlineData("kept", 1, false)]
    public void IsValid_ShouldCheckStatusAndNoteLength(string status, int length, bool valid) =>
        new Review(status, new string('a', length)).IsValid().Should().Be(valid);

    [Fact]
    public void IsValid_ShouldRefuse_WhenNoteHoldsANullCharacter() => new Review("useful", "a\0b").IsValid().Should().BeFalse();

    [Fact]
    public void Apply_ShouldCarryTheVersionAndReviewer_WhenAReviewIsStored()
    {
        var updatedAt = new DateTimeOffset(2026, 1, 2, 3, 4, 5, 678, TimeSpan.Zero);
        var reviewer = new Reviewer("subject", "Name");

        var video = new Video("v", "Title", "https://example.test/v", "Creator", "short")
            .Apply(new StoredReview(new Review("useful", "note"), reviewer, updatedAt));

        video.Status.Should().Be("useful");
        video.Note.Should().Be("note");
        video.UpdatedAt.Should().Be(updatedAt);
        video.Reviewer.Should().Be(reviewer);
    }
}
