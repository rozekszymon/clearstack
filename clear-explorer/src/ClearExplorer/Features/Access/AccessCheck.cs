namespace ClearExplorer.Features.Access;

/// <summary>
/// One thing ClearExplorer does with a resource, the permission Azure checks for it, and the smallest built-in
/// role that grants it.
/// </summary>
internal sealed record AccessCheck(string Id, string Label, string Operation, bool IsDataAction, string SuggestedRole, AccessPlane Plane = AccessPlane.Azure);
