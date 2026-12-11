namespace ClearExplorer.Features.Preferences;

/// <summary>What ClearExplorer remembers between runs.</summary>
internal sealed record UserPreferences(IReadOnlyList<Favorite> Favorites, string? LastSubscriptionId)
{
    public const int MaxFavorites = 500;

    public static UserPreferences Empty { get; } = new([], null);
}
