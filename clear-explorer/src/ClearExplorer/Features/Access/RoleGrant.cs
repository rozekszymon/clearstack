namespace ClearExplorer.Features.Access;

/// <summary>
/// A role of the signed-in user that applies to the resource, with where it is assigned. <see cref="Eligible"/>:
/// a PIM role not activated yet, so it grants nothing now; <see cref="Until"/>: when an activation or eligibility ends.
/// </summary>
internal sealed record RoleGrant(
    string RoleName,
    string Scope,
    string ScopeLabel,
    bool Inherited,
    bool ViaGroup,
    bool Conditional,
    AccessPlane Plane,
    IReadOnlyList<RolePermissions> Permissions,
    bool Eligible = false,
    DateTimeOffset? Until = null);
