using System.ComponentModel.DataAnnotations;

namespace ClearExplorer.Features.Preferences;

/// <summary>
/// A starred item. <see cref="Key"/> identifies it (for example "table:stdemo/Orders"); <see cref="Open"/> holds
/// what the UI needs to open it again. Names and resource ids only: never a key or a value.
/// </summary>
internal sealed record Favorite(
    [property: Required, StringLength(600)] string Key,
    [property: Required, StringLength(200)] string Title,
    [property: Required, StringLength(40)] string Kind,
    [property: StringLength(100)] string? SubscriptionId,
    [property: StringLength(2000)] string? Open);
