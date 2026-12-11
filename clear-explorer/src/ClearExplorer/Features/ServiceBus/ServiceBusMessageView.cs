using System.Globalization;
using Azure.Messaging.ServiceBus;

namespace ClearExplorer.Features.ServiceBus;

/// <summary>What the message list and the detail pane show of one peeked message.</summary>
internal sealed record ServiceBusMessageView(
    long SequenceNumber,
    string? MessageId,
    string? Subject,
    string? ContentType,
    string? CorrelationId,
    string? SessionId,
    DateTimeOffset EnqueuedTime,
    DateTimeOffset? ScheduledEnqueueTime,
    int DeliveryCount,
    string? DeadLetterReason,
    string? DeadLetterErrorDescription,
    string? DeadLetterSource,
    long Size,
    MessageBody Body,
    IReadOnlyDictionary<string, string?> ApplicationProperties)
{
    public static ServiceBusMessageView From(ServiceBusReceivedMessage message)
    {
        ArgumentNullException.ThrowIfNull(message);
        return new ServiceBusMessageView(
            message.SequenceNumber,
            message.MessageId,
            message.Subject,
            message.ContentType,
            message.CorrelationId,
            message.SessionId,
            message.EnqueuedTime,
            message.ScheduledEnqueueTime == default ? null : message.ScheduledEnqueueTime,
            message.DeliveryCount,
            message.DeadLetterReason,
            message.DeadLetterErrorDescription,
            message.DeadLetterSource,
            message.Body.ToMemory().Length,
            MessageBodyFormatter.Format(message.Body.ToMemory()),
            message.ApplicationProperties.ToDictionary(
                p => p.Key,
                p => Convert.ToString(p.Value, CultureInfo.InvariantCulture),
                StringComparer.Ordinal));
    }
}
