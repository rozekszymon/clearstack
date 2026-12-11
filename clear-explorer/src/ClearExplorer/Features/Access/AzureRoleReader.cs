using Azure;
using Azure.Core;
using Azure.ResourceManager.Authorization.Models;
using Azure.ResourceManager;
using Azure.ResourceManager.Authorization;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.Access;

/// <summary>
/// Reads the Azure RBAC roles that apply to a resource for one user: assigned to the user or to one of the user's
/// groups, on the resource or any scope above it. Needs Microsoft.Authorization/roleAssignments/read (Reader has it).
/// </summary>
internal sealed class AzureRoleReader(ArmClients arms, ListCache cache)
{
    public async Task<IReadOnlyList<RoleGrant>> GetAsync(ResourceIdentifier resource, string objectId, CancellationToken cancellationToken)
    {
        var assignments = await arms.Current.GetRoleAssignments(resource)
            .GetAllAsync($"assignedTo('{objectId}')", cancellationToken: cancellationToken)
            .ToListAsync(cancellationToken);

        var activations = await ActivationsAsync(resource, cancellationToken);
        var grants = new List<RoleGrant>(assignments.Count);
        foreach (var data in assignments.Select(a => a.Data))
        {
            var definition = await DefinitionAsync(data.RoleDefinitionId, cancellationToken);
            var (label, inherited) = ScopeLabels.Describe(data.Scope ?? string.Empty, resource);
            grants.Add(new RoleGrant(
                definition.Name,
                data.Scope ?? string.Empty,
                label,
                inherited,
                !string.Equals(data.PrincipalId?.ToString(), objectId, StringComparison.OrdinalIgnoreCase),
                !string.IsNullOrEmpty(data.Condition),
                AccessPlane.Azure,
                definition.Permissions,
                Until: activations.GetValueOrDefault(data.Id.ToString())));
        }

        return grants;
    }

    /// <summary>
    /// PIM roles the user may activate that would apply to the resource. Empty where PIM is not in use or cannot be
    /// read: eligibility only adds advice, it never changes what the user may do now.
    /// </summary>
    public async Task<IReadOnlyList<RoleGrant>> GetEligibleAsync(ResourceIdentifier resource, string objectId, CancellationToken cancellationToken)
    {
        List<RoleEligibilityScheduleInstanceData> instances;
        try
        {
            instances = await arms.Current.GetRoleEligibilityScheduleInstances(SubscriptionScope(resource))
                .GetAllAsync("asTarget()", cancellationToken)
                .Select(i => i.Data)
                .ToListAsync(cancellationToken);
        }
        catch (RequestFailedException)
        {
            return [];
        }

        var grants = new List<RoleGrant>();
        foreach (var data in instances.Where(i => i.RoleDefinitionId is not null && AppliesTo(i.Scope ?? string.Empty, resource)))
        {
            var definition = await DefinitionAsync(data.RoleDefinitionId!, cancellationToken);
            var (label, inherited) = ScopeLabels.Describe(data.Scope ?? string.Empty, resource);
            grants.Add(new RoleGrant(
                definition.Name,
                data.Scope ?? string.Empty,
                label,
                inherited,
                !string.Equals(data.PrincipalId?.ToString(), objectId, StringComparison.OrdinalIgnoreCase),
                !string.IsNullOrEmpty(data.Condition),
                AccessPlane.Azure,
                definition.Permissions,
                Eligible: true,
                Until: data.EndOn));
        }

        return grants;
    }

    /// <summary>True when a role at <paramref name="scope"/> covers the resource: the resource itself or a scope above it.</summary>
    internal static bool AppliesTo(string scope, ResourceIdentifier resource)
    {
        var normalized = scope.TrimEnd('/');
        var id = resource.ToString();
        return normalized.Length == 0
            || normalized.StartsWith("/providers/Microsoft.Management/managementGroups/", StringComparison.OrdinalIgnoreCase)
            || string.Equals(normalized, id, StringComparison.OrdinalIgnoreCase)
            || id.StartsWith(normalized + "/", StringComparison.OrdinalIgnoreCase);
    }

    // End time of each active PIM activation, keyed by the role assignment it created.
    private async Task<Dictionary<string, DateTimeOffset?>> ActivationsAsync(ResourceIdentifier resource, CancellationToken cancellationToken)
    {
        try
        {
            return await arms.Current.GetRoleAssignmentScheduleInstances(SubscriptionScope(resource))
                .GetAllAsync("asTarget()", cancellationToken)
                .Select(i => i.Data)
                .Where(d => d.AssignmentType == RoleAssignmentScheduleAssignmentType.Activated && d.OriginRoleAssignmentId is not null)
                .ToDictionaryAsync(d => d.OriginRoleAssignmentId!.ToString(), d => d.EndOn, StringComparer.OrdinalIgnoreCase, cancellationToken);
        }
        catch (RequestFailedException)
        {
            return new Dictionary<string, DateTimeOffset?>(StringComparer.OrdinalIgnoreCase);
        }
    }

    private static ResourceIdentifier SubscriptionScope(ResourceIdentifier resource) => new($"/subscriptions/{resource.SubscriptionId}");

    // Role definitions never change during a run; built-in ones are shared by every assignment.
    private Task<(string Name, IReadOnlyList<RolePermissions> Permissions)> DefinitionAsync(ResourceIdentifier id, CancellationToken cancellationToken) =>
        cache.GetAsync<(string, IReadOnlyList<RolePermissions>)>(
            $"roledef:{id.Name}",
            async ct =>
            {
                var definition = (await arms.Current.GetAuthorizationRoleDefinitionResource(id).GetAsync(ct)).Value.Data;
                IReadOnlyList<RolePermissions> permissions =
                [
                    .. definition.Permissions.Select(p => new RolePermissions([.. p.Actions], [.. p.NotActions], [.. p.DataActions], [.. p.NotDataActions])),
                ];
                return (definition.RoleName, permissions);
            },
            refresh: false,
            cancellationToken);
}
