using ClearExplorer.Features.Tables;

namespace ClearExplorer.Tests.Features.Tables;

public sealed class TablesEndpointsTests
{
    private const string Account = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg/providers/Microsoft.DocumentDB/databaseAccounts/cosmos-demo";

    [Fact]
    public void CosmosAccountId_MatchingAccount_ReturnsId() => Assert.NotNull(TablesEndpoints.CosmosAccountId(Account, "cosmos-demo"));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not an id")]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg/providers/Microsoft.Storage/storageAccounts/cosmosdemo")]
    [InlineData("/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg/providers/Microsoft.DocumentDB/databaseAccounts/other")]
    public void CosmosAccountId_OtherValue_ReturnsNull(string? accountId) => Assert.Null(TablesEndpoints.CosmosAccountId(accountId, "cosmos-demo"));
}
