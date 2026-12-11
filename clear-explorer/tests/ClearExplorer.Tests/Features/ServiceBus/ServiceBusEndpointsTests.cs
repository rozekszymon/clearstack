using ClearExplorer.Features.ServiceBus;

namespace ClearExplorer.Tests.Features.ServiceBus;

public sealed class ServiceBusEndpointsTests
{
    [Fact]
    public void Validate_ConfirmMatchesPath_ReturnsNoProblem()
    {
        var problem = ServiceBusEndpoints.Validate("sb-orders", new BulkRequest("events/subscriptions/billing", true, "events/subscriptions/billing", null), out var path);

        Assert.Null(problem);
        Assert.Equal("billing", path.Subscription);
    }

    [Theory]
    [InlineData("orders", "")]
    [InlineData("orders", "Orders")]
    [InlineData("orders", "invoices")]
    public void Validate_ConfirmDiffers_ReturnsProblem(string entity, string confirm) =>
        Assert.NotNull(ServiceBusEndpoints.Validate("sb-orders", new BulkRequest(entity, false, confirm, null), out _));

    [Fact]
    public void Validate_BadNamespace_ReturnsProblem() =>
        Assert.NotNull(ServiceBusEndpoints.Validate("evil.example.com", new BulkRequest("orders", false, "orders", null), out _));
}
