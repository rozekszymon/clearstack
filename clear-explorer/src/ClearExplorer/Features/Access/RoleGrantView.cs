namespace ClearExplorer.Features.Access;

/// <summary>A role as the UI shows it, without its permission lists.</summary>
internal sealed record RoleGrantView(
    string RoleName, string Scope, string ScopeLabel, bool Inherited, bool ViaGroup, bool Conditional, AccessPlane Plane, bool Eligible, DateTimeOffset? Until);
