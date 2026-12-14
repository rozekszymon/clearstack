using System.ComponentModel.DataAnnotations;

namespace ClearExplorer.Features.Preferences;

internal static class PreferencesEndpoints
{
    public static IEndpointRouteBuilder MapPreferences(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/preferences");
        group.MapGet("/", (PreferencesStore store, CancellationToken ct) => store.ReadAsync(ct));
        group.MapPut("/favorites", SetFavoriteAsync);
        group.MapDelete("/favorites", RemoveFavoriteAsync);
        group.MapPut("/subscription", SetSubscriptionAsync);
        group.MapPut("/devops", AddOrganizationAsync);
        group.MapDelete("/devops", RemoveOrganizationAsync);
        return app;
    }

    private static async Task<IResult> SetFavoriteAsync(Favorite favorite, PreferencesStore store, CancellationToken cancellationToken)
    {
        if (!IsValid(favorite))
        {
            return Results.Problem("Favourite is missing a key, title or kind, or a field is too long.", statusCode: StatusCodes.Status400BadRequest);
        }

        var result = await store.UpdateAsync(p => AddFavorite(p, favorite), cancellationToken);
        return Results.Ok(result);
    }

    private static async Task<IResult> RemoveFavoriteAsync(string key, PreferencesStore store, CancellationToken cancellationToken) =>
        Results.Ok(await store.UpdateAsync(p => p with { Favorites = [.. p.Favorites.Where(f => !string.Equals(f.Key, key, StringComparison.Ordinal))] }, cancellationToken));

    private static async Task<IResult> SetSubscriptionAsync(Guid id, PreferencesStore store, CancellationToken cancellationToken) =>
        Results.Ok(await store.UpdateAsync(p => p with { LastSubscriptionId = id.ToString() }, cancellationToken));

    private static async Task<IResult> AddOrganizationAsync(string organization, PreferencesStore store, CancellationToken cancellationToken) =>
        DevOps.DevOpsNames.IsOrganization(organization)
            ? Results.Ok(await store.UpdateAsync(p => AddOrganization(p, organization), cancellationToken))
            : Results.Problem("Not a valid Azure DevOps organization name.", statusCode: StatusCodes.Status400BadRequest);

    private static async Task<IResult> RemoveOrganizationAsync(string organization, PreferencesStore store, CancellationToken cancellationToken) =>
        Results.Ok(await store.UpdateAsync(
            p => p with { DevOpsOrganizations = [.. (p.DevOpsOrganizations ?? []).Where(o => !string.Equals(o, organization, StringComparison.OrdinalIgnoreCase))] },
            cancellationToken));

    internal static UserPreferences AddOrganization(UserPreferences preferences, string organization)
    {
        var others = (preferences.DevOpsOrganizations ?? []).Where(o => !string.Equals(o, organization, StringComparison.OrdinalIgnoreCase));
        return preferences with { DevOpsOrganizations = [.. others.Append(organization).TakeLast(UserPreferences.MaxOrganizations)] };
    }

    /// <summary>Adds or replaces a favourite by key; the newest goes last, the list stays within its limit.</summary>
    internal static UserPreferences AddFavorite(UserPreferences preferences, Favorite favorite)
    {
        var others = preferences.Favorites.Where(f => !string.Equals(f.Key, favorite.Key, StringComparison.Ordinal));
        return preferences with { Favorites = [.. others.Append(favorite).TakeLast(UserPreferences.MaxFavorites)] };
    }

    internal static bool IsValid(Favorite favorite) =>
        Validator.TryValidateObject(favorite, new ValidationContext(favorite), null, validateAllProperties: true);
}
