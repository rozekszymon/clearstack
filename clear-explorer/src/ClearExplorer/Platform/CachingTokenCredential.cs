using System.Collections.Concurrent;
using Azure.Core;

namespace ClearExplorer.Platform;

/// <summary>
/// Keeps each access token until shortly before it expires. The Azure CLI credential starts a process per
/// request (about a second), and every account, table and namespace has its own SDK client.
/// </summary>
internal sealed class CachingTokenCredential(TokenCredential inner, TimeProvider clock) : TokenCredential
{
    internal static readonly TimeSpan RefreshMargin = TimeSpan.FromMinutes(5);
    private readonly ConcurrentDictionary<string, Lazy<Task<AccessToken>>> _tokens = new(StringComparer.Ordinal);

    public override AccessToken GetToken(TokenRequestContext requestContext, CancellationToken cancellationToken) =>
        GetTokenAsync(requestContext, cancellationToken).AsTask().GetAwaiter().GetResult();

    public override async ValueTask<AccessToken> GetTokenAsync(TokenRequestContext requestContext, CancellationToken cancellationToken)
    {
        var key = Key(requestContext);
        var cached = _tokens.GetOrAdd(key, _ => Fetch(requestContext));
        var token = await AwaitAsync(key, cached, cancellationToken);
        if (token.ExpiresOn - RefreshMargin > clock.GetUtcNow())
        {
            return token;
        }

        // Close to expiry: fetch once more and use that token, however short its remaining life.
        var fresh = Fetch(requestContext);
        _tokens.TryUpdate(key, fresh, cached);
        return await AwaitAsync(key, fresh, cancellationToken);
    }

    /// <summary>Forgets every token, so the next request of each scope asks the inner credential again.</summary>
    public void Clear() => _tokens.Clear();

    private Lazy<Task<AccessToken>> Fetch(TokenRequestContext context) =>
        new(() => inner.GetTokenAsync(context, CancellationToken.None).AsTask());

    private async Task<AccessToken> AwaitAsync(string key, Lazy<Task<AccessToken>> entry, CancellationToken cancellationToken)
    {
        try
        {
            return await entry.Value.WaitAsync(cancellationToken);
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            // A failed sign-in must not stay cached: drop it, then let the caller see the error.
            _tokens.TryRemove(new KeyValuePair<string, Lazy<Task<AccessToken>>>(key, entry));
            throw;
        }
    }

    private static string Key(TokenRequestContext context) =>
        string.Join('|', context.TenantId ?? string.Empty, context.Claims ?? string.Empty, string.Join(' ', context.Scopes));
}
