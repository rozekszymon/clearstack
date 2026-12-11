using ClearExplorer.Features.ServiceBus;

namespace ClearExplorer.Tests.Features.ServiceBus;

public sealed class ServiceBusEntityPathTests
{
    [Fact]
    public void TryParse_Queue_HasNoSubscription()
    {
        Assert.True(ServiceBusEntityPath.TryParse("orders", out var path));
        Assert.Equal("orders", path.QueueOrTopic);
        Assert.Null(path.Subscription);
        Assert.Equal("orders", path.SendTarget);
    }

    [Fact]
    public void TryParse_Subscription_SendsBackToTopic()
    {
        Assert.True(ServiceBusEntityPath.TryParse("events/Subscriptions/billing", out var path));
        Assert.Equal("events", path.QueueOrTopic);
        Assert.Equal("billing", path.Subscription);
        Assert.Equal("events", path.SendTarget);
        Assert.Equal("events/subscriptions/billing", path.ToString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("events/billing")]
    [InlineData("events/subscriptions/")]
    [InlineData("orders/$deadletterqueue")]
    [InlineData("a/b/c/d")]
    public void TryParse_Invalid_ReturnsFalse(string? value) => Assert.False(ServiceBusEntityPath.TryParse(value, out _));
}
