using ClearExplorer.Platform;

namespace ClearExplorer.Tests.Platform;

public sealed class ListCacheTests
{
    private readonly ManualClock _clock = new(new DateTimeOffset(2026, 12, 11, 12, 0, 0, TimeSpan.Zero));

    [Fact]
    public async Task GetAsync_SecondCallWithinLifetime_LoadsOnce()
    {
        var cache = new ListCache(_clock);
        var loads = 0;

        await cache.GetAsync("k", _ => Task.FromResult(++loads), refresh: false, TestContext.Current.CancellationToken);
        _clock.Now += ListCache.Lifetime;
        var second = await cache.GetAsync("k", _ => Task.FromResult(++loads), refresh: false, TestContext.Current.CancellationToken);

        Assert.Equal(1, second);
        Assert.Equal(1, loads);
    }

    [Fact]
    public async Task GetAsync_AfterLifetime_LoadsAgain()
    {
        var cache = new ListCache(_clock);
        var loads = 0;

        await cache.GetAsync("k", _ => Task.FromResult(++loads), refresh: false, TestContext.Current.CancellationToken);
        _clock.Now += ListCache.Lifetime + TimeSpan.FromSeconds(1);
        var second = await cache.GetAsync("k", _ => Task.FromResult(++loads), refresh: false, TestContext.Current.CancellationToken);

        Assert.Equal(2, second);
    }

    [Fact]
    public async Task GetAsync_Refresh_LoadsAgain()
    {
        var cache = new ListCache(_clock);
        var loads = 0;

        await cache.GetAsync("k", _ => Task.FromResult(++loads), refresh: false, TestContext.Current.CancellationToken);
        var second = await cache.GetAsync("k", _ => Task.FromResult(++loads), refresh: true, TestContext.Current.CancellationToken);

        Assert.Equal(2, second);
    }

    [Fact]
    public async Task GetAsync_ConcurrentCallers_ShareOneLoad()
    {
        var cache = new ListCache(_clock);
        var loads = 0;
        var gate = new TaskCompletionSource<int>();

        var first = cache.GetAsync("k", _ => { Interlocked.Increment(ref loads); return gate.Task; }, refresh: false, TestContext.Current.CancellationToken);
        var second = cache.GetAsync("k", _ => { Interlocked.Increment(ref loads); return gate.Task; }, refresh: false, TestContext.Current.CancellationToken);
        gate.SetResult(7);

        var results = await Task.WhenAll(first, second);
        Assert.Equal([7, 7], results);
        Assert.Equal(1, loads);
    }

    [Fact]
    public async Task GetAsync_FailedLoad_IsNotCached()
    {
        var cache = new ListCache(_clock);

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            cache.GetAsync<int>("k", _ => throw new InvalidOperationException("boom"), refresh: false, TestContext.Current.CancellationToken));
        var value = await cache.GetAsync("k", _ => Task.FromResult(3), refresh: false, TestContext.Current.CancellationToken);

        Assert.Equal(3, value);
    }

    [Fact]
    public async Task Invalidate_Prefix_DropsMatchingKeysOnly()
    {
        var cache = new ListCache(_clock);
        var loads = 0;
        await cache.GetAsync("sb:one", _ => Task.FromResult(++loads), refresh: false, TestContext.Current.CancellationToken);
        await cache.GetAsync("tables:one", _ => Task.FromResult(++loads), refresh: false, TestContext.Current.CancellationToken);

        cache.Invalidate("sb:");
        var sb = await cache.GetAsync("sb:one", _ => Task.FromResult(++loads), refresh: false, TestContext.Current.CancellationToken);
        var tables = await cache.GetAsync("tables:one", _ => Task.FromResult(++loads), refresh: false, TestContext.Current.CancellationToken);

        Assert.Equal(3, sb);
        Assert.Equal(2, tables);
    }
}
