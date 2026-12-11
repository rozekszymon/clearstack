using System.Collections.Concurrent;
using System.Globalization;
using Azure.Core;

namespace ClearExplorer.Platform;

/// <summary>
/// The app's credential: the sign-in chain (Azure CLI first) until a new token is asked for. The CLI hands out its
/// cached token until close to expiry, so new group memberships (PIM for groups) would wait up to an hour; a fresh
/// token comes from ClearExplorer's own sign-in for the same account, asked once per scope to be issued after now.
/// </summary>
internal sealed class SessionCredential(TokenCredential chain) : TokenCredential
{
    private readonly ConcurrentDictionary<string, byte> _renewed = new(StringComparer.Ordinal);
    private TokenCredential? _own;
    private long _notBefore;

    public bool UsesOwnSignIn => Volatile.Read(ref _own) is not null;

    public void UseOwnSignIn(TokenCredential own, DateTimeOffset notBefore)
    {
        Volatile.Write(ref _own, own);
        Interlocked.Exchange(ref _notBefore, notBefore.ToUnixTimeSeconds());
        _renewed.Clear();
    }

    public void UseChain() => Volatile.Write(ref _own, null);

    public override AccessToken GetToken(TokenRequestContext requestContext, CancellationToken cancellationToken) =>
        GetTokenAsync(requestContext, cancellationToken).AsTask().GetAwaiter().GetResult();

    public override async ValueTask<AccessToken> GetTokenAsync(TokenRequestContext requestContext, CancellationToken cancellationToken)
    {
        var own = Volatile.Read(ref _own);
        if (own is null)
        {
            return await chain.GetTokenAsync(requestContext, cancellationToken);
        }

        var scope = string.Join(' ', requestContext.Scopes);
        if (requestContext.Claims is not null || !_renewed.TryAdd(scope, 0))
        {
            return await own.GetTokenAsync(requestContext, cancellationToken);
        }

        try
        {
            var fresh = new TokenRequestContext(
                requestContext.Scopes, requestContext.ParentRequestId, NotBeforeClaims(Interlocked.Read(ref _notBefore)), requestContext.TenantId, requestContext.IsCaeEnabled);
            return await own.GetTokenAsync(fresh, cancellationToken);
        }
        catch (Exception)
        {
            _renewed.TryRemove(scope, out _);
            throw;
        }
    }

    // The claims request Resource Manager itself sends when it needs a token issued after a policy change.
    internal static string NotBeforeClaims(long unixSeconds) =>
        "{\"access_token\":{\"nbf\":{\"essential\":true,\"value\":\"" + unixSeconds.ToString(CultureInfo.InvariantCulture) + "\"}}}";
}
