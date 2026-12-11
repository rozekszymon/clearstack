using Azure.Messaging.ServiceBus;

namespace ClearExplorer.Features.ServiceBus;

/// <summary>Builds the message that goes back to the entity: same body and properties, without the dead-letter marks.</summary>
internal static class ResubmitCopy
{
    internal static readonly string[] DeadLetterProperties = ["DeadLetterReason", "DeadLetterErrorDescription"];

    public static ServiceBusMessage Create(ServiceBusReceivedMessage original)
    {
        var copy = new ServiceBusMessage(original);
        foreach (var key in DeadLetterProperties)
        {
            copy.ApplicationProperties.Remove(key);
        }

        return copy;
    }
}
