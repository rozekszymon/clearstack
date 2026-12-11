namespace ClearExplorer.Features.Discovery;

internal static class DiscoveryEndpoints
{
    public static IEndpointRouteBuilder MapDiscovery(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/subscriptions");
        group.MapGet("/", (bool? refresh, DiscoveryService service, CancellationToken ct) => service.GetSubscriptionsAsync(refresh ?? false, ct));
        group.MapGet("/{subscriptionId:guid}/storage", (Guid subscriptionId, bool? refresh, DiscoveryService service, CancellationToken ct) =>
            service.GetStorageAccountsAsync(subscriptionId.ToString(), refresh ?? false, ct));
        group.MapGet("/{subscriptionId:guid}/cosmos", (Guid subscriptionId, bool? refresh, DiscoveryService service, CancellationToken ct) =>
            service.GetCosmosTableAccountsAsync(subscriptionId.ToString(), refresh ?? false, ct));
        group.MapGet("/{subscriptionId:guid}/servicebus", (Guid subscriptionId, bool? refresh, DiscoveryService service, CancellationToken ct) =>
            service.GetServiceBusNamespacesAsync(subscriptionId.ToString(), refresh ?? false, ct));
        group.MapGet("/{subscriptionId:guid}/websites", (Guid subscriptionId, bool? refresh, DiscoveryService service, CancellationToken ct) =>
            service.GetWebSitesAsync(subscriptionId.ToString(), refresh ?? false, ct));
        return app;
    }
}
