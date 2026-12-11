using System.Collections.Concurrent;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.Queues;

/// <summary>Peeks storage queues with the Storage Queue Data Reader role; nothing is dequeued.</summary>
internal sealed class QueueBrowser(DataPlaneClients clients, ListCache cache)
{
    public const int MaxPeek = 32;
    private const int CountParallelism = 16;

    /// <summary>Lists queues with their counts; the counts are one call per queue, so they run in parallel.</summary>
    public Task<IReadOnlyList<QueueSummary>> GetQueuesAsync(string account, bool refresh, CancellationToken cancellationToken) =>
        cache.GetAsync<IReadOnlyList<QueueSummary>>($"queues:{account}", ct => LoadQueuesAsync(account, ct), refresh, cancellationToken);

    public async Task<IReadOnlyList<QueueMessageView>> PeekAsync(string account, string queue, CancellationToken cancellationToken)
    {
        var messages = await clients.Queues(account).GetQueueClient(queue).PeekMessagesAsync(MaxPeek, cancellationToken);
        return
        [
            .. messages.Value.Select(m =>
            {
                var (body, wasBase64) = QueueBodyDecoder.Decode(m.Body.ToString());
                return new QueueMessageView(m.MessageId, m.InsertedOn, m.ExpiresOn, m.DequeueCount, body, wasBase64);
            }),
        ];
    }

    private async Task<IReadOnlyList<QueueSummary>> LoadQueuesAsync(string account, CancellationToken cancellationToken)
    {
        var service = clients.Queues(account);
        var names = await service.GetQueuesAsync(cancellationToken: cancellationToken).Select(q => q.Name).ToListAsync(cancellationToken);
        var counts = new ConcurrentDictionary<string, int>(StringComparer.Ordinal);
        await Parallel.ForEachAsync(
            names,
            new ParallelOptions { MaxDegreeOfParallelism = CountParallelism, CancellationToken = cancellationToken },
            async (name, ct) => counts[name] = (await service.GetQueueClient(name).GetPropertiesAsync(ct)).Value.ApproximateMessagesCount);
        return [.. names.Select(n => new QueueSummary(n, counts.TryGetValue(n, out var count) ? count : null))];
    }
}
