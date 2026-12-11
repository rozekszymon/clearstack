namespace ClearExplorer.Features.Access;

/// <summary>One permission block of a role definition, as Azure stores it.</summary>
internal sealed record RolePermissions(
    IReadOnlyList<string> Actions,
    IReadOnlyList<string> NotActions,
    IReadOnlyList<string> DataActions,
    IReadOnlyList<string> NotDataActions);
