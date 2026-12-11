using Azure.Core;

namespace ClearExplorer.Features.Access;

/// <summary>Says in words where a role assignment sits relative to the resource it applies to.</summary>
internal static class ScopeLabels
{
    public static (string Label, bool Inherited) Describe(string scope, ResourceIdentifier resource)
    {
        ArgumentNullException.ThrowIfNull(resource);
        var normalized = scope.TrimEnd('/');
        if (normalized.Length == 0)
        {
            return ("root (whole directory)", true);
        }

        if (string.Equals(normalized, resource.ToString(), StringComparison.OrdinalIgnoreCase))
        {
            return ("this resource", false);
        }

        if (normalized.StartsWith(resource + "/", StringComparison.OrdinalIgnoreCase) || normalized.StartsWith("/dbs/", StringComparison.OrdinalIgnoreCase))
        {
            return ($"part of it: {normalized[(normalized.LastIndexOf('/') + 1)..]}", false);
        }

        if (normalized.StartsWith("/providers/Microsoft.Management/managementGroups/", StringComparison.OrdinalIgnoreCase))
        {
            return ($"management group {normalized[(normalized.LastIndexOf('/') + 1)..]}", true);
        }

        var id = new ResourceIdentifier(normalized);
        return id.ResourceType.ToString() switch
        {
            "Microsoft.Resources/resourceGroups" => ($"resource group {id.Name}", true),
            "Microsoft.Resources/subscriptions" => ("subscription", true),
            _ => ($"{id.ResourceType.Type} {id.Name}", true),
        };
    }
}
