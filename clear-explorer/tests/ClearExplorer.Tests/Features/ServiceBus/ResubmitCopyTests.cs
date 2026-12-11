using Azure.Messaging.ServiceBus;
using ClearExplorer.Features.ServiceBus;

namespace ClearExplorer.Tests.Features.ServiceBus;

public sealed class ResubmitCopyTests
{
    [Fact]
    public void Create_DeadLetteredMessage_KeepsBodyAndPropertiesWithoutDeadLetterMarks()
    {
        var original = ServiceBusModelFactory.ServiceBusReceivedMessage(
            body: BinaryData.FromString("{\"id\":1}"),
            messageId: "orders-0001",
            subject: "OrderPlaced",
            properties: new Dictionary<string, object>(StringComparer.Ordinal)
            {
                ["source"] = "seed",
                ["DeadLetterReason"] = "ValidationFailed",
                ["DeadLetterErrorDescription"] = "Amount must be positive",
            });

        var copy = ResubmitCopy.Create(original);

        Assert.Equal("{\"id\":1}", copy.Body.ToString());
        Assert.Equal("orders-0001", copy.MessageId);
        Assert.Equal("OrderPlaced", copy.Subject);
        Assert.Equal("seed", copy.ApplicationProperties["source"]);
        Assert.False(copy.ApplicationProperties.ContainsKey("DeadLetterReason"));
        Assert.False(copy.ApplicationProperties.ContainsKey("DeadLetterErrorDescription"));
    }
}
