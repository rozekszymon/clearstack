using ClearExplorer.Features.Preferences;

namespace ClearExplorer.Tests.Features.Preferences;

public sealed class PreferencesStoreTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "clear-explorer-tests", Guid.NewGuid().ToString("N"));

    private string FilePath => Path.Combine(_folder, "preferences.json");

    [Fact]
    public async Task ReadAsync_NoFile_ReturnsEmpty()
    {
        using var store = new PreferencesStore(FilePath);

        var preferences = await store.ReadAsync(TestContext.Current.CancellationToken);

        Assert.Empty(preferences.Favorites);
        Assert.Null(preferences.LastSubscriptionId);
    }

    [Fact]
    public async Task UpdateAsync_ThenNewStore_ReadsSameFavorites()
    {
        using (var store = new PreferencesStore(FilePath))
        {
            await store.UpdateAsync(p => PreferencesEndpoints.AddFavorite(p, Favorite("table:storage:stdemo/Orders")), TestContext.Current.CancellationToken);
        }

        using var reopened = new PreferencesStore(FilePath);
        var preferences = await reopened.ReadAsync(TestContext.Current.CancellationToken);

        Assert.Equal("table:storage:stdemo/Orders", Assert.Single(preferences.Favorites).Key);
    }

    [Fact]
    public async Task ReadAsync_BrokenFile_ReturnsEmpty()
    {
        Directory.CreateDirectory(_folder);
        await File.WriteAllTextAsync(FilePath, "{ not json", TestContext.Current.CancellationToken);
        using var store = new PreferencesStore(FilePath);

        var preferences = await store.ReadAsync(TestContext.Current.CancellationToken);

        Assert.Empty(preferences.Favorites);
    }

    [Fact]
    public void AddOrganization_SameNameAnyCase_KeepsOneAndMovesLast()
    {
        var start = UserPreferences.Empty with { DevOpsOrganizations = ["demo-org", "other"] };

        var updated = PreferencesEndpoints.AddOrganization(start, "Demo-Org");

        Assert.Equal(["other", "Demo-Org"], updated.DevOpsOrganizations!);
    }

    [Fact]
    public void AddFavorite_SameKey_ReplacesAndMovesLast()
    {
        var start = new UserPreferences([Favorite("a"), Favorite("b")], null);

        var updated = PreferencesEndpoints.AddFavorite(start, Favorite("a") with { Title = "renamed" });

        Assert.Equal(["b", "a"], updated.Favorites.Select(f => f.Key), StringComparer.Ordinal);
        Assert.Equal("renamed", updated.Favorites[1].Title);
    }

    [Fact]
    public void AddFavorite_OverLimit_DropsOldest()
    {
        var start = new UserPreferences([.. Enumerable.Range(0, UserPreferences.MaxFavorites).Select(i => Favorite($"k{i}"))], null);

        var updated = PreferencesEndpoints.AddFavorite(start, Favorite("new"));

        Assert.Equal(UserPreferences.MaxFavorites, updated.Favorites.Count);
        Assert.Equal("k1", updated.Favorites[0].Key);
        Assert.Equal("new", updated.Favorites[^1].Key);
    }

    [Theory]
    [InlineData("", "Orders", "table", false)]
    [InlineData("table:x", "", "table", false)]
    [InlineData("table:x", "Orders", "table", true)]
    public void IsValid_RequiredFields(string key, string title, string kind, bool expected) =>
        Assert.Equal(expected, PreferencesEndpoints.IsValid(new Favorite(key, title, kind, null, null)));

    public void Dispose()
    {
        if (Directory.Exists(_folder))
        {
            Directory.Delete(_folder, recursive: true);
        }
    }

    private static Favorite Favorite(string key) => new(key, key, "table", null, "{}");
}
