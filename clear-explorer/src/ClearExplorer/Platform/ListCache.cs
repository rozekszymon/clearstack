using System.Collections.Concurrent;

namespace ClearExplorer.Platform;

/// <summary>
/// Short-lived cache for lists that rarely change (subscriptions, accounts, tables, entities): a second visit
/// is instant, and <c>refresh</c> fetches again. Concurrent callers of one key share one fetch.
/// </summary>
internal sealed class ListCache(TimeProvider clock)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(5);
    private readonly ConcurrentDictionary<string, Entry> _entries = new(StringComparer.Ordinal);

    public async Task<T> GetAsync<T>(string key, Func<CancellationToken, Task<T>> load, bool refresh, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(load);
        var now = clock.GetUtcNow();
        var entry = _entries.AddOrUpdate(
            key,
            _ => new Entry(Start(load), now),
            (_, existing) => refresh || now - existing.CreatedAt > Lifetime || existing.HasFailed
                ? new Entry(Start(load), now)
                : existing);

        try
        {
            return (T)(await entry.Load.Value.WaitAsync(cancellationToken))!;
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            _entries.TryRemove(new KeyValuePair<string, Entry>(key, entry));
            throw;
        }
    }

    public void Clear() => _entries.Clear();

    public void Invalidate(string keyPrefix)
    {
        foreach (var key in _entries.Keys.Where(k => k.StartsWith(keyPrefix, StringComparison.Ordinal)))
        {
            _entries.TryRemove(key, out _);
        }
    }

    // The load runs without the caller's token: another caller may be waiting for the same result.
    private static Lazy<Task<object?>> Start<T>(Func<CancellationToken, Task<T>> load) =>
        new(() => Task.Run(async () => (object?)await load(CancellationToken.None)));

    private sealed record Entry(Lazy<Task<object?>> Load, DateTimeOffset CreatedAt)
    {
        public bool HasFailed => Load.IsValueCreated && (Load.Value.IsFaulted || Load.Value.IsCanceled);
    }
}
