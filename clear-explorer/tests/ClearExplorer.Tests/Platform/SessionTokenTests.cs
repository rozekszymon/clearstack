using ClearExplorer.Platform;

namespace ClearExplorer.Tests.Platform;

public sealed class SessionTokenTests
{
    [Fact]
    public void Matches_SameValue_ReturnsTrue() => Assert.True(new SessionToken("abc123").Matches("abc123"));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("abc124")]
    [InlineData("abc1234")]
    public void Matches_OtherValue_ReturnsFalse(string? candidate) => Assert.False(new SessionToken("abc123").Matches(candidate));

    [Fact]
    public void Constructor_Default_CreatesLongRandomToken()
    {
        var first = new SessionToken();
        var second = new SessionToken();

        Assert.Equal(64, first.Value.Length);
        Assert.NotEqual(first.Value, second.Value, StringComparer.Ordinal);
    }
}
