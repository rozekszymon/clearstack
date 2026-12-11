using ClearExplorer.Features.Access;

namespace ClearExplorer.Tests.Features.Access;

public sealed class PermissionMatcherTests
{
    private const string ReadEntities = "Microsoft.Storage/storageAccounts/tableServices/tables/entities/read";

    [Theory]
    [InlineData("*", true)]
    [InlineData("Microsoft.Storage/*", true)]
    [InlineData("microsoft.storage/storageaccounts/tableservices/tables/entities/read", true)]
    [InlineData("Microsoft.Storage/storageAccounts/tableServices/*/read", true)]
    [InlineData("Microsoft.Storage/storageAccounts/blobServices/*", false)]
    [InlineData("Microsoft.Storage/storageAccounts/tableServices/tables/entities/write", false)]
    [InlineData("*/write", false)]
    public void Matches_Pattern(string pattern, bool expected) => Assert.Equal(expected, PermissionMatcher.Matches(pattern, ReadEntities));

    [Fact]
    public void Allows_DataActionGranted_ReturnsTrue() =>
        Assert.True(PermissionMatcher.Allows([Role(dataActions: ["Microsoft.Storage/storageAccounts/tableServices/tables/entities/*"])], ReadEntities, isDataAction: true));

    [Fact]
    public void Allows_OnlyControlPlaneWildcard_DoesNotGrantData()
    {
        // Owner and Contributor have Actions "*" but no DataActions: they cannot read table rows.
        Assert.False(PermissionMatcher.Allows([Role(actions: ["*"])], ReadEntities, isDataAction: true));
    }

    [Fact]
    public void Allows_NotDataActionExcludes_ReturnsFalse() =>
        Assert.False(PermissionMatcher.Allows(
            [Role(dataActions: ["Microsoft.Storage/*"], notDataActions: ["Microsoft.Storage/storageAccounts/tableServices/*"])],
            ReadEntities,
            isDataAction: true));

    [Fact]
    public void Allows_ExclusionInOtherBlock_DoesNotApply() =>
        Assert.True(PermissionMatcher.Allows(
            [Role(dataActions: ["Microsoft.Storage/*"]), Role(dataActions: ["Microsoft.Storage/*"], notDataActions: ["*"])],
            ReadEntities,
            isDataAction: true));

    [Fact]
    public void Allows_ReaderAndListAction_ReturnsFalse() =>
        Assert.False(PermissionMatcher.Allows([Role(actions: ["*/read"])], "Microsoft.Web/sites/config/list/action", isDataAction: false));

    private static RolePermissions Role(string[]? actions = null, string[]? dataActions = null, string[]? notDataActions = null) =>
        new(actions ?? [], [], dataActions ?? [], notDataActions ?? []);
}
