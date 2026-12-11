using Azure.Core;
using Azure.ResourceManager;
using Azure.ResourceManager.ServiceBus;
using Azure.ResourceManager.ServiceBus.Models;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.ServiceBus;

/// <summary>
/// Lists entities and their counts through Resource Manager, so Reader on the namespace is enough. Queues and
/// topics load side by side, and the subscriptions of every topic load in parallel.
/// </summary>
internal sealed class ServiceBusCatalog(ArmClients arms, ListCache cache)
{
    private const int TopicParallelism = 16;

    public static string CacheKey(ResourceIdentifier namespaceId) => $"sb-entities:{namespaceId}";

    public Task<IReadOnlyList<ServiceBusEntityView>> GetEntitiesAsync(ResourceIdentifier namespaceId, bool refresh, CancellationToken cancellationToken) =>
        cache.GetAsync(CacheKey(namespaceId), ct => LoadAsync(namespaceId, ct), refresh, cancellationToken);

    private async Task<IReadOnlyList<ServiceBusEntityView>> LoadAsync(ResourceIdentifier namespaceId, CancellationToken cancellationToken)
    {
        var ns = arms.Current.GetServiceBusNamespaceResource(namespaceId);
        var queuesTask = ns.GetServiceBusQueues().GetAllAsync(cancellationToken: cancellationToken)
            .Select(q => new ServiceBusEntityView(q.Data.Name, "queue", q.Data.Name, Counts(q.Data.CountDetails), q.Data.RequiresSession ?? false, []))
            .ToListAsync(cancellationToken).AsTask();
        var topics = await ns.GetServiceBusTopics().GetAllAsync(cancellationToken: cancellationToken).ToListAsync(cancellationToken);

        var views = new ServiceBusEntityView[topics.Count];
        await Parallel.ForEachAsync(
            Enumerable.Range(0, topics.Count),
            new ParallelOptions { MaxDegreeOfParallelism = TopicParallelism, CancellationToken = cancellationToken },
            async (i, ct) => views[i] = await TopicViewAsync(topics[i], ct));

        return [.. await queuesTask, .. views];
    }

    private static async Task<ServiceBusEntityView> TopicViewAsync(ServiceBusTopicResource topic, CancellationToken cancellationToken)
    {
        var name = topic.Data.Name;
        var subscriptions = await topic.GetServiceBusSubscriptions().GetAllAsync(cancellationToken: cancellationToken)
            .Select(s => new ServiceBusEntityView(
                s.Data.Name,
                "subscription",
                new ServiceBusEntityPath(name, s.Data.Name).ToString(),
                Counts(s.Data.CountDetails),
                s.Data.RequiresSession ?? false,
                []))
            .ToListAsync(cancellationToken);
        return new ServiceBusEntityView(name, "topic", name, Counts(topic.Data.CountDetails), false, subscriptions);
    }

    private static EntityCounts? Counts(MessageCountDetails? details) => details is null
        ? null
        : new EntityCounts(
            details.ActiveMessageCount ?? 0,
            details.DeadLetterMessageCount ?? 0,
            details.ScheduledMessageCount ?? 0,
            details.TransferDeadLetterMessageCount ?? 0);
}
