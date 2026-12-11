namespace ClearExplorer.Features.Access;

/// <summary>
/// One feature: whether the user's active roles allow it, which roles do, which PIM roles would after activation,
/// and the command that would grant it.
/// </summary>
internal sealed record AccessCheckResult(
    string Id,
    string Label,
    string Operation,
    bool Granted,
    IReadOnlyList<string> GrantedBy,
    IReadOnlyList<string> EligibleBy,
    string SuggestedRole,
    string? Command);
