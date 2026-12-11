using System.Text.Json;

namespace ClearExplorer.Features.Preferences;

/// <summary>
/// Keeps favourites in one JSON file in the user's profile (~/.clear-explorer/preferences.json). The browser's own
/// storage cannot be used: the port, and with it the origin, changes on every run.
/// </summary>
internal sealed class PreferencesStore(string path) : IDisposable
{
    private static readonly JsonSerializerOptions _json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly SemaphoreSlim _lock = new(1, 1);

    public static string DefaultPath =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".clear-explorer", "preferences.json");

    public async Task<UserPreferences> ReadAsync(CancellationToken cancellationToken)
    {
        await _lock.WaitAsync(cancellationToken);
        try
        {
            return await ReadUnlockedAsync(cancellationToken);
        }
        finally
        {
            _lock.Release();
        }
    }

    public async Task<UserPreferences> UpdateAsync(Func<UserPreferences, UserPreferences> change, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(change);
        await _lock.WaitAsync(cancellationToken);
        try
        {
            var updated = change(await ReadUnlockedAsync(cancellationToken));
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var temp = path + ".tmp";
            await File.WriteAllTextAsync(temp, JsonSerializer.Serialize(updated, _json), cancellationToken);
            File.Move(temp, path, overwrite: true);
            return updated;
        }
        finally
        {
            _lock.Release();
        }
    }

    public void Dispose() => _lock.Dispose();

    private async Task<UserPreferences> ReadUnlockedAsync(CancellationToken cancellationToken)
    {
        if (!File.Exists(path))
        {
            return UserPreferences.Empty;
        }

        try
        {
            await using var stream = File.OpenRead(path);
            return await JsonSerializer.DeserializeAsync<UserPreferences>(stream, _json, cancellationToken) ?? UserPreferences.Empty;
        }
        catch (JsonException)
        {
            // A hand-edited, broken file must not stop the app: start empty and overwrite it on the next change.
            return UserPreferences.Empty;
        }
    }
}
