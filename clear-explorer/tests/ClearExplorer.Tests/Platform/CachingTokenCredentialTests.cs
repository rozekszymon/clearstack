using Azure.Core;
using ClearExplorer.Platform;

namespace ClearExplorer.Tests.Platform;

public sealed class CachingTokenCredentialTests
{
    private static readonly TokenRequestContext _arm = new(["https://management.azure.com/.default"]);
    private static readonly TokenRequestContext _storage = new(["https://storage.azure.com/.default"]);
    private readonly ManualClock _clock = new(new DateTimeOffset(2026, 12, 11, 12, 0, 0, TimeSpan.Zero));

    [Fact]
    public async Task GetTokenAsync_SameScope_AsksInnerOnce()
    {
        var inner = new CountingCredential(_clock.Now.AddHours(1));
        var credential = new CachingTokenCredential(inner, _clock);

        await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);
        await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);

        Assert.Equal(1, inner.Calls);
    }

    [Fact]
    public async Task GetTokenAsync_OtherScope_AsksInnerAgain()
    {
        var inner = new CountingCredential(_clock.Now.AddHours(1));
        var credential = new CachingTokenCredential(inner, _clock);

        await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);
        await credential.GetTokenAsync(_storage, TestContext.Current.CancellationToken);

        Assert.Equal(2, inner.Calls);
    }

    [Fact]
    public async Task GetTokenAsync_InsideRefreshMargin_GetsNewToken()
    {
        var inner = new CountingCredential(_clock.Now.AddHours(1));
        var credential = new CachingTokenCredential(inner, _clock);

        await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);
        _clock.Now = _clock.Now.AddHours(1) - CachingTokenCredential.RefreshMargin;
        await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);

        Assert.Equal(2, inner.Calls);
    }

    [Fact]
    public async Task GetTokenAsync_InnerFails_NextCallRetries()
    {
        var inner = new CountingCredential(_clock.Now.AddHours(1)) { FailFirst = true };
        var credential = new CachingTokenCredential(inner, _clock);

        await Assert.ThrowsAsync<InvalidOperationException>(async () => await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken));
        var token = await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);

        Assert.Equal("token-2", token.Token);
    }

    [Fact]
    public async Task Clear_ThenGetToken_AsksInnerAgain()
    {
        var inner = new CountingCredential(_clock.Now.AddHours(1));
        var credential = new CachingTokenCredential(inner, _clock);

        await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);
        credential.Clear();
        var token = await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);

        Assert.Equal("token-2", token.Token);
    }

    private sealed class CountingCredential(DateTimeOffset expiresOn) : TokenCredential
    {
        public int Calls { get; private set; }

        public bool FailFirst { get; init; }

        public override AccessToken GetToken(TokenRequestContext requestContext, CancellationToken cancellationToken) => Next();

        public override ValueTask<AccessToken> GetTokenAsync(TokenRequestContext requestContext, CancellationToken cancellationToken) => ValueTask.FromResult(Next());

        private AccessToken Next()
        {
            Calls++;
            return FailFirst && Calls == 1 ? throw new InvalidOperationException("sign-in failed") : new AccessToken($"token-{Calls}", expiresOn);
        }
    }
}
