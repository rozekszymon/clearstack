using Azure.Core;
using Azure.ResourceManager;
using Azure.ResourceManager.AppService;
using Azure.ResourceManager.CosmosDB;
using Azure.ResourceManager.Resources;
using Azure.ResourceManager.ServiceBus;
using Azure.ResourceManager.Storage;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.Discovery;

/// <summary>Lists what the signed-in account can see through Azure Resource Manager (Reader is enough), cached for a few minutes.</summary>
internal sealed class DiscoveryService(ArmClients arms, ListCache cache)
{
    private const string TableCapability = "EnableTable";

    public Task<IReadOnlyList<SubscriptionSummary>> GetSubscriptionsAsync(bool refresh, CancellationToken cancellationToken) =>
        cache.GetAsync<IReadOnlyList<SubscriptionSummary>>(
            "subscriptions",
            async ct =>
            {
                var result = await arms.Current.GetSubscriptions().GetAllAsync(ct)
                    .Select(s => new SubscriptionSummary(s.Data.SubscriptionId, s.Data.DisplayName))
                    .ToListAsync(ct);
                return [.. result.OrderBy(s => s.Name, StringComparer.OrdinalIgnoreCase)];
            },
            refresh,
            cancellationToken);

    public Task<IReadOnlyList<ResourceSummary>> GetStorageAccountsAsync(string subscriptionId, bool refresh, CancellationToken cancellationToken) =>
        ListAsync($"storage:{subscriptionId}", refresh, ct => Subscription(subscriptionId).GetStorageAccountsAsync(ct)
            .Select(a => Summary(a.Data.Id, a.Data.Name, a.Data.Location, a.Data.Kind?.ToString())), cancellationToken);

    public Task<IReadOnlyList<ResourceSummary>> GetCosmosTableAccountsAsync(string subscriptionId, bool refresh, CancellationToken cancellationToken) =>
        ListAsync($"cosmos:{subscriptionId}", refresh, ct => Subscription(subscriptionId).GetCosmosDBAccountsAsync(ct)
            .Where(a => a.Data.Capabilities.Any(c => string.Equals(c.Name, TableCapability, StringComparison.OrdinalIgnoreCase)))
            .Select(a => Summary(a.Data.Id, a.Data.Name, a.Data.Location, "cosmos")), cancellationToken);

    public Task<IReadOnlyList<ResourceSummary>> GetServiceBusNamespacesAsync(string subscriptionId, bool refresh, CancellationToken cancellationToken) =>
        ListAsync($"servicebus:{subscriptionId}", refresh, ct => Subscription(subscriptionId).GetServiceBusNamespacesAsync(ct)
            .Select(n => Summary(n.Data.Id, n.Data.Name, n.Data.Location, n.Data.Sku?.Name.ToString())), cancellationToken);

    public Task<IReadOnlyList<ResourceSummary>> GetWebSitesAsync(string subscriptionId, bool refresh, CancellationToken cancellationToken) =>
        ListAsync($"websites:{subscriptionId}", refresh, ct => Subscription(subscriptionId).GetWebSitesAsync(ct)
            .Select(s => Summary(s.Data.Id, s.Data.Name, s.Data.Location, s.Data.Kind)), cancellationToken);

    private Task<IReadOnlyList<ResourceSummary>> ListAsync(
        string key, bool refresh, Func<CancellationToken, IAsyncEnumerable<ResourceSummary>> list, CancellationToken cancellationToken) =>
        cache.GetAsync<IReadOnlyList<ResourceSummary>>(
            key,
            async ct =>
            {
                var items = await list(ct).ToListAsync(ct);
                return [.. items.OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase)];
            },
            refresh,
            cancellationToken);

    private SubscriptionResource Subscription(string subscriptionId) =>
        arms.Current.GetSubscriptionResource(SubscriptionResource.CreateResourceIdentifier(subscriptionId));

    private static ResourceSummary Summary(ResourceIdentifier id, string name, AzureLocation location, string? kind) =>
        new(id.ToString(), name, id.ResourceGroupName ?? string.Empty, location.Name, kind);
}
