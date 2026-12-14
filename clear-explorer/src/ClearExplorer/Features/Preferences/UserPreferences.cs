namespace ClearExplorer.Features.Preferences;

/// <summary>What ClearExplorer remembers between runs.</summary>
internal sealed record UserPreferences(IReadOnlyList<Favorite> Favorites, string? LastSubscriptionId, IReadOnlyList<string>? DevOpsOrganizations = null,
    IReadOnlyDictionary<string, Guid>? PipelineWorkspaces = null)
{
    public const int MaxFavorites = 500;
    public const int MaxOrganizations = 20;

    public static UserPreferences Empty { get; } = new([], null);
}
