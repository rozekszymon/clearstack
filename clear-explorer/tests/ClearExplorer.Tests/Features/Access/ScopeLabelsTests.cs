using Azure.Core;
using ClearExplorer.Features.Access;

namespace ClearExplorer.Tests.Features.Access;

public sealed class ScopeLabelsTests
{
    private const string Subscription = "/subscriptions/00000000-0000-0000-0000-000000000001";
    private static readonly ResourceIdentifier _account = new($"{Subscription}/resourceGroups/rg-demo/providers/Microsoft.Storage/storageAccounts/stdemo");

    [Theory]
    [InlineData(Subscription + "/resourceGroups/rg-demo/providers/Microsoft.Storage/storageAccounts/stdemo", "this resource", false)]
    [InlineData(Subscription + "/resourceGroups/rg-demo", "resource group rg-demo", true)]
    [InlineData(Subscription, "subscription", true)]
    [InlineData("/providers/Microsoft.Management/managementGroups/platform", "management group platform", true)]
    [InlineData("/", "root (whole directory)", true)]
    [InlineData(Subscription + "/resourceGroups/rg-demo/providers/Microsoft.Storage/storageAccounts/stdemo/tableServices/default/tables/Orders", "part of it: Orders", false)]
    public void Describe_Scope(string scope, string label, bool inherited) =>
        Assert.Equal((label, inherited), ScopeLabels.Describe(scope, _account));
}
