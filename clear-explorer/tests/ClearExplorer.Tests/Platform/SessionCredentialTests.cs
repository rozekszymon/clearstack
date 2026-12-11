using Azure.Core;
using ClearExplorer.Platform;

namespace ClearExplorer.Tests.Platform;

public sealed class SessionCredentialTests
{
    private static readonly TokenRequestContext _arm = new(["https://management.azure.com/.default"]);
    private static readonly TokenRequestContext _storage = new(["https://storage.azure.com/.default"]);
    private static readonly DateTimeOffset _now = new(2026, 12, 11, 15, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task GetTokenAsync_Default_UsesChain()
    {
        var chain = new RecordingCredential("chain");
        var credential = new SessionCredential(chain);

        var token = await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);

        Assert.Equal("chain", token.Token);
        Assert.False(credential.UsesOwnSignIn);
    }

    [Fact]
    public async Task GetTokenAsync_AfterUseOwnSignIn_FirstCallPerScopeAsksForTokenIssuedAfterNow()
    {
        var own = new RecordingCredential("own");
        var credential = new SessionCredential(new RecordingCredential("chain"));
        credential.UseOwnSignIn(own, _now);

        await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);
        await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);
        await credential.GetTokenAsync(_storage, TestContext.Current.CancellationToken);

        Assert.Equal(
            ["{\"access_token\":{\"nbf\":{\"essential\":true,\"value\":\"1797001200\"}}}", null, "{\"access_token\":{\"nbf\":{\"essential\":true,\"value\":\"1797001200\"}}}"],
            own.Claims);
    }

    [Fact]
    public async Task GetTokenAsync_ChallengeClaims_PassedThroughUnchanged()
    {
        var own = new RecordingCredential("own");
        var credential = new SessionCredential(new RecordingCredential("chain"));
        credential.UseOwnSignIn(own, _now);

        await credential.GetTokenAsync(new TokenRequestContext(_arm.Scopes, claims: "{\"access_token\":{}}"), TestContext.Current.CancellationToken);

        Assert.Equal(["{\"access_token\":{}}"], own.Claims);
    }

    [Fact]
    public async Task UseChain_AfterOwnSignIn_UsesChainAgain()
    {
        var credential = new SessionCredential(new RecordingCredential("chain"));
        credential.UseOwnSignIn(new RecordingCredential("own"), _now);

        credential.UseChain();
        var token = await credential.GetTokenAsync(_arm, TestContext.Current.CancellationToken);

        Assert.Equal("chain", token.Token);
    }

    private sealed class RecordingCredential(string name) : TokenCredential
    {
        public List<string?> Claims { get; } = [];

        public override AccessToken GetToken(TokenRequestContext requestContext, CancellationToken cancellationToken) => Next(requestContext);

        public override ValueTask<AccessToken> GetTokenAsync(TokenRequestContext requestContext, CancellationToken cancellationToken) =>
            ValueTask.FromResult(Next(requestContext));

        private AccessToken Next(TokenRequestContext context)
        {
            Claims.Add(context.Claims);
            return new AccessToken(name, _now.AddHours(1));
        }
    }
}
