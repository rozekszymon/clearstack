using ClearExplorer.Platform;

namespace ClearExplorer.Tests.Platform;

public sealed class AzureNamesTests
{
    [Theory]
    [InlineData("stdemo01", true)]
    [InlineData("abc", true)]
    [InlineData("ab", false)]
    [InlineData("StDemo", false)]
    [InlineData("st-demo", false)]
    [InlineData("evil.example.com#", false)]
    [InlineData("abcdefghijklmnopqrstuvwxy", false)]
    public void IsStorageAccount_Name_MatchesAzureRules(string name, bool expected) =>
        Assert.Equal(expected, AzureNames.IsStorageAccount(name));

    [Theory]
    [InlineData("sb-orders-prod", true)]
    [InlineData("sb1234", true)]
    [InlineData("sb12", false)]
    [InlineData("1sbnamespace", false)]
    [InlineData("sb-ends-with-", false)]
    [InlineData("evil.example.com", false)]
    public void IsServiceBusNamespace_Name_MatchesAzureRules(string name, bool expected) =>
        Assert.Equal(expected, AzureNames.IsServiceBusNamespace(name));

    [Fact]
    public void ServiceBusHost_ValidName_PointsAtServiceBus() =>
        Assert.Equal("sb-orders.servicebus.windows.net", AzureNames.ServiceBusHost("sb-orders"));

    [Theory]
    [InlineData("cosmos-demo-01", true)]
    [InlineData("abc", true)]
    [InlineData("ab", false)]
    [InlineData("Cosmos", false)]
    [InlineData("-cosmos", false)]
    [InlineData("evil.example.com", false)]
    public void IsCosmosAccount_ValidatesName(string name, bool expected) => Assert.Equal(expected, AzureNames.IsCosmosAccount(name));
}
