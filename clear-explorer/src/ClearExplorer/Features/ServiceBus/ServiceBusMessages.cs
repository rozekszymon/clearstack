using Azure.Messaging.ServiceBus;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.ServiceBus;

/// <summary>
/// Data-plane message work. Peek needs Azure Service Bus Data Receiver; purge too; resubmit needs Data Receiver
/// on the source and Data Sender on the target.
/// </summary>
internal sealed class ServiceBusMessages(DataPlaneClients clients)
{
    public const int MaxPeek = 500;
    public const int MaxResubmit = 5000;
    private const int BatchSize = 250;
    private static readonly TimeSpan _batchWait = TimeSpan.FromSeconds(2);

    public async Task<IReadOnlyList<ServiceBusMessageView>> PeekAsync(
        string ns, ServiceBusEntityPath entity, bool deadLetter, int max, long? fromSequenceNumber, CancellationToken cancellationToken)
    {
        await using var receiver = CreateReceiver(ns, entity, deadLetter, ServiceBusReceiveMode.PeekLock);
        var messages = await receiver.PeekMessagesAsync(Math.Clamp(max, 1, MaxPeek), fromSequenceNumber, cancellationToken);
        return [.. messages.Select(ServiceBusMessageView.From)];
    }

    public async Task<BulkResult> PurgeAsync(string ns, ServiceBusEntityPath entity, bool deadLetter, CancellationToken cancellationToken)
    {
        await using var receiver = CreateReceiver(ns, entity, deadLetter, ServiceBusReceiveMode.ReceiveAndDelete);
        var deleted = 0;
        while (true)
        {
            var batch = await receiver.ReceiveMessagesAsync(BatchSize, _batchWait, cancellationToken);
            if (batch.Count == 0)
            {
                return new BulkResult(deleted, 0);
            }

            deleted += batch.Count;
        }
    }

    /// <summary>
    /// Moves dead-lettered messages back: each one is sent first and completed after, so a failure in between
    /// leaves a duplicate rather than a lost message. Messages not selected are released at the end.
    /// </summary>
    public async Task<BulkResult> ResubmitAsync(string ns, ServiceBusEntityPath entity, IReadOnlyCollection<long>? selected, CancellationToken cancellationToken)
    {
        var wanted = selected is { Count: > 0 } ? new HashSet<long>(selected) : null;
        await using var receiver = CreateReceiver(ns, entity, deadLetter: true, ServiceBusReceiveMode.PeekLock);
        await using var sender = clients.ServiceBus(ns).CreateSender(entity.SendTarget);
        var skipped = new List<ServiceBusReceivedMessage>();
        var resubmitted = 0;

        try
        {
            while (resubmitted < MaxResubmit && (wanted is null || wanted.Count > 0))
            {
                var batch = await receiver.ReceiveMessagesAsync(BatchSize, _batchWait, cancellationToken);
                if (batch.Count == 0)
                {
                    break;
                }

                foreach (var message in batch)
                {
                    if (wanted is not null && !wanted.Remove(message.SequenceNumber))
                    {
                        skipped.Add(message);
                        continue;
                    }

                    await sender.SendMessageAsync(ResubmitCopy.Create(message), cancellationToken);
                    await receiver.CompleteMessageAsync(message, cancellationToken);
                    resubmitted++;
                }
            }
        }
        finally
        {
            await ReleaseAsync(receiver, skipped);
        }

        return new BulkResult(resubmitted, wanted?.Count ?? 0);
    }

    private ServiceBusReceiver CreateReceiver(string ns, ServiceBusEntityPath entity, bool deadLetter, ServiceBusReceiveMode mode)
    {
        var options = new ServiceBusReceiverOptions
        {
            ReceiveMode = mode,
            SubQueue = deadLetter ? SubQueue.DeadLetter : SubQueue.None,
        };
        var client = clients.ServiceBus(ns);
        return entity.Subscription is null
            ? client.CreateReceiver(entity.QueueOrTopic, options)
            : client.CreateReceiver(entity.QueueOrTopic, entity.Subscription, options);
    }

    private static async Task ReleaseAsync(ServiceBusReceiver receiver, List<ServiceBusReceivedMessage> messages)
    {
        foreach (var message in messages)
        {
            try
            {
                await receiver.AbandonMessageAsync(message, cancellationToken: CancellationToken.None);
            }
            catch (ServiceBusException ex) when (ex.Reason == ServiceBusFailureReason.MessageLockLost)
            {
                // The lock already ran out, so the message is visible again anyway.
            }
        }
    }
}
