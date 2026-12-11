using Azure;
using Azure.Core;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.Access;

/// <summary>Builds the access report: the user's roles on a resource and, per feature, whether they are enough.</summary>
internal sealed class AccessService(SignedInUser user, AzureRoleReader azureRoles, CosmosRoleReader cosmosRoles)
{
    public async Task<AccessReport> GetReportAsync(ResourceIdentifier resource, CancellationToken cancellationToken)
    {
        var identity = await user.GetAsync(cancellationToken);
        var checks = AccessCatalog.For(resource.ResourceType.ToString());
        var roles = new List<RoleGrant>();
        var warnings = new List<string>();

        if (identity.ObjectId is null)
        {
            warnings.Add("The sign-in token carries no object id, so your role assignments cannot be listed.");
        }
        else
        {
            await CollectAsync(() => azureRoles.GetAsync(resource, identity.ObjectId, cancellationToken), roles, warnings,
                "You may not read role assignments here (Microsoft.Authorization/roleAssignments/read, part of Reader), so the Azure RBAC list may be incomplete.");
            roles.AddRange(await azureRoles.GetEligibleAsync(resource, identity.ObjectId, cancellationToken));
            if (checks.Any(c => c.Plane == AccessPlane.CosmosDataPlane))
            {
                await CollectAsync(() => cosmosRoles.GetAsync(resource, identity.ObjectId, cancellationToken), roles, warnings,
                    "You may not read the Cosmos DB data-plane role assignments of this account, so that list may be incomplete.");
                warnings.Add("Cosmos DB data-plane roles given to a group you belong to are not shown here.");
            }
        }

        var results = checks.Select(check => Evaluate(check, roles, resource, identity)).ToList();
        var views = roles
            .OrderBy(r => r.Eligible)
            .Select(r => new RoleGrantView(r.RoleName, r.Scope, r.ScopeLabel, r.Inherited, r.ViaGroup, r.Conditional, r.Plane, r.Eligible, r.Until))
            .ToList();
        return new AccessReport(identity.Name, identity.SignInName, resource.Name, resource.ResourceType.ToString(), results, views, warnings);
    }

    internal static AccessCheckResult Evaluate(AccessCheck check, IReadOnlyList<RoleGrant> roles, ResourceIdentifier resource, UserIdentity identity)
    {
        var allowing = roles.Where(r => r.Plane == check.Plane && PermissionMatcher.Allows(r.Permissions, check.Operation, check.IsDataAction)).ToList();
        var grantedBy = Names(allowing.Where(r => !r.Eligible));
        var eligibleBy = grantedBy.Count > 0 ? [] : Names(allowing.Where(r => r.Eligible));
        var granted = grantedBy.Count > 0;
        return new AccessCheckResult(
            check.Id, check.Label, check.Operation, granted, grantedBy, eligibleBy, check.SuggestedRole, granted || eligibleBy.Count > 0 ? null : Command(check, resource, identity));

        static List<string> Names(IEnumerable<RoleGrant> grants) => [.. grants.Select(r => r.RoleName).Distinct(StringComparer.Ordinal)];
    }

    /// <summary>The command an owner of the resource runs to grant the missing role to this user, at the smallest scope.</summary>
    internal static string Command(AccessCheck check, ResourceIdentifier resource, UserIdentity identity)
    {
        if (check.Plane == AccessPlane.CosmosDataPlane)
        {
            var body = $"{{\"properties\":{{\"roleDefinitionId\":\"{resource}/tableRoleDefinitions/{AccessCatalog.CosmosDataReaderId}\",\"scope\":\"{resource}\",\"principalId\":\"{identity.ObjectId}\"}}}}";
            return $"az rest --method PUT --url \"https://management.azure.com{resource}/tableRoleAssignments/{Guid.NewGuid()}?api-version=2024-12-01-preview\" --body '{body}'";
        }

        var assignee = identity.ObjectId is null ? identity.SignInName : identity.ObjectId;
        var principalType = identity.ObjectId is null ? string.Empty : " --assignee-principal-type User";
        return $"az role assignment create --assignee-object-id {assignee}{principalType} --role \"{check.SuggestedRole}\" --scope {resource}";
    }

    private static async Task CollectAsync(Func<Task<IReadOnlyList<RoleGrant>>> read, List<RoleGrant> roles, List<string> warnings, string deniedMessage)
    {
        try
        {
            roles.AddRange(await read());
        }
        catch (RequestFailedException ex) when (ex.Status == StatusCodes.Status403Forbidden)
        {
            warnings.Add(deniedMessage);
        }
    }
}
