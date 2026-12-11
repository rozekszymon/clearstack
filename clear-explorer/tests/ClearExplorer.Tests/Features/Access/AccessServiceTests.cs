using Azure.Core;
using ClearExplorer.Features.Access;
using ClearExplorer.Platform;

namespace ClearExplorer.Tests.Features.Access;

public sealed class AccessServiceTests
{
    private static readonly ResourceIdentifier _account =
        new("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-demo/providers/Microsoft.Storage/storageAccounts/stdemo");
    private static readonly UserIdentity _user = new("Ada Lovelace", "11111111-1111-1111-1111-111111111111", "ada@example.com");
    private static readonly AccessCheck _tables = AccessCatalog.For("Microsoft.Storage/storageAccounts")[0];

    [Fact]
    public void Evaluate_RoleGrantsOperation_ListsRoleAndNoCommand()
    {
        var result = AccessService.Evaluate(_tables, [Grant("Storage Table Data Reader", dataActions: ["Microsoft.Storage/storageAccounts/tableServices/tables/entities/read"])], _account, _user);

        Assert.True(result.Granted);
        Assert.Equal(["Storage Table Data Reader"], result.GrantedBy);
        Assert.Null(result.Command);
    }

    [Fact]
    public void Evaluate_OnlyOwner_NotGrantedWithCommand()
    {
        var result = AccessService.Evaluate(_tables, [Grant("Owner", actions: ["*"])], _account, _user);

        Assert.False(result.Granted);
        Assert.Equal(
            $"az role assignment create --assignee-object-id {_user.ObjectId} --assignee-principal-type User --role \"Storage Table Data Reader\" --scope {_account}",
            result.Command);
    }

    [Fact]
    public void Evaluate_RoleOnOtherPlane_DoesNotCount()
    {
        var cosmos = new ResourceIdentifier("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-demo/providers/Microsoft.DocumentDB/databaseAccounts/cosmos-demo");
        var tables = AccessCatalog.For(cosmos.ResourceType.ToString()).Single(c => c.Plane == AccessPlane.CosmosDataPlane);

        var result = AccessService.Evaluate(tables, [Grant("Storage Table Data Reader", dataActions: ["*"])], cosmos, _user);

        Assert.False(result.Granted);
        Assert.Contains("tableRoleAssignments", result.Command, StringComparison.Ordinal);
        Assert.Contains(AccessCatalog.CosmosDataReaderId, result.Command, StringComparison.Ordinal);
    }

    [Fact]
    public void Evaluate_OnlyEligibleRole_NotGrantedPointsToActivation()
    {
        var eligible = Grant("Storage Table Data Reader", dataActions: ["Microsoft.Storage/storageAccounts/tableServices/tables/entities/read"]) with { Eligible = true };

        var result = AccessService.Evaluate(_tables, [eligible, Grant("Owner", actions: ["*"])], _account, _user);

        Assert.False(result.Granted);
        Assert.Equal(["Storage Table Data Reader"], result.EligibleBy);
        Assert.Null(result.Command);
    }

    [Fact]
    public void Evaluate_ActiveAndEligible_GrantedWithoutEligibleList()
    {
        var reader = Grant("Storage Table Data Reader", dataActions: ["*"]);

        var result = AccessService.Evaluate(_tables, [reader, reader with { RoleName = "Storage Table Data Contributor", Eligible = true }], _account, _user);

        Assert.True(result.Granted);
        Assert.Empty(result.EligibleBy);
    }

    [Theory]
    [InlineData("", true)]
    [InlineData("/providers/Microsoft.Management/managementGroups/mg-demo", true)]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001", true)]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-demo", true)]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-demo/providers/Microsoft.Storage/storageAccounts/stdemo", true)]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-demo2", false)]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-demo/providers/Microsoft.Storage/storageAccounts/stdemo2", false)]
    public void AppliesTo_ScopeAboveOrAtResource(string scope, bool expected) => Assert.Equal(expected, AzureRoleReader.AppliesTo(scope, _account));

    [Theory]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg/providers/Microsoft.Storage/storageAccounts/stdemo", true)]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg/providers/Microsoft.Web/sites/func-demo", true)]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg/providers/Microsoft.KeyVault/vaults/kv-demo", false)]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001", false)]
    [InlineData("not an id", false)]
    [InlineData(null, false)]
    public void TryParse_OnlySupportedResources(string? value, bool expected) => Assert.Equal(expected, AccessEndpoints.TryParse(value, out _));

    private static RoleGrant Grant(string name, string[]? actions = null, string[]? dataActions = null) =>
        new(name, _account.ToString(), "this resource", false, false, false, AccessPlane.Azure, [new RolePermissions(actions ?? [], [], dataActions ?? [], [])]);
}
