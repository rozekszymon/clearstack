using ClearExplorer.Platform;

namespace ClearExplorer.Features.Session;

/// <summary>
/// Makes a role change visible without a restart: forgets cached tokens, lists and role assignments, and the SDK
/// clients that hold tokens. With <c>newToken</c> it also gets a token issued now, for group changes (PIM for groups).
/// </summary>
internal sealed class AccessRefresher(
    SessionCredential session,
    CachingTokenCredential tokens,
    ListCache cache,
    ArmClients arms,
    DataPlaneClients data,
    SignedInUser user,
    OwnSignIn ownSignIn,
    TimeProvider clock) : IDisposable
{
    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task<TokenStatus> StatusAsync(CancellationToken cancellationToken) =>
        ToStatus(await user.GetAsync(cancellationToken));

    /// <returns>The new status, or null when the browser sign-in returned another account than the one signed in.</returns>
    public async Task<TokenStatus?> RefreshAsync(bool newToken, CancellationToken cancellationToken)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            var before = await user.GetAsync(cancellationToken);
            if (newToken)
            {
                var own = await ownSignIn.CreateAsync(before.TenantId, before.SignInName, cancellationToken);
                session.UseOwnSignIn(own, clock.GetUtcNow());
            }

            await ForgetAsync();
            var after = await user.GetAsync(cancellationToken);
            if (string.Equals(after.ObjectId, before.ObjectId, StringComparison.OrdinalIgnoreCase))
            {
                return ToStatus(after);
            }

            // Never switch accounts behind the user's back: go back to the sign-in that was in use.
            session.UseChain();
            await ForgetAsync();
            return null;
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task ForgetAsync()
    {
        tokens.Clear();
        cache.Clear();
        arms.Reset();
        await data.ResetAsync();
    }

    public void Dispose() => _gate.Dispose();

    private TokenStatus ToStatus(UserIdentity identity) =>
        new(identity.Name, identity.TokenIssuedAt, identity.TokenExpiresOn, session.UsesOwnSignIn);
}
