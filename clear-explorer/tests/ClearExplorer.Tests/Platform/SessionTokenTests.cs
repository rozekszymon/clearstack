using ClearExplorer.Platform;
using Microsoft.AspNetCore.Http;

namespace ClearExplorer.Tests.Platform;

public sealed class SessionTokenTests
{
    [Theory]
    [InlineData("/api/log-analytics", true, 200)]
    [InlineData("/API/log-analytics", false, 401)]
    public async Task ApiResponsesAreNotCached(string path, bool authenticated, int expected)
    {
        var context = new DefaultHttpContext();
        context.Request.Path = path;
        var token = new SessionToken();
        if (authenticated)
        {
            context.Request.Headers[SessionToken.HeaderName] = token.Value;
        }

        var middleware = new SessionTokenMiddleware(_ => Task.CompletedTask, token);
        await middleware.InvokeAsync(context);
        Assert.Equal(expected, context.Response.StatusCode);
        Assert.Equal("no-store", context.Response.Headers.CacheControl.ToString());
    }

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
