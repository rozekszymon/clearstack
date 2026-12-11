namespace ClearExplorer.Features.Access;

/// <summary>What the signed-in user may do with one resource, and the roles behind it.</summary>
internal sealed record AccessReport(
    string Account,
    string? SignInName,
    string ResourceName,
    string ResourceType,
    IReadOnlyList<AccessCheckResult> Checks,
    IReadOnlyList<RoleGrantView> Roles,
    IReadOnlyList<string> Warnings);
