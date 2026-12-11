#:property PublishAot=false
#:package Azure.Identity@1.21.0
#:package Azure.Data.Tables@12.13.0
#:package Azure.Storage.Blobs@12.30.2
#:package Azure.Storage.Queues@12.28.2
#:package Azure.Messaging.ServiceBus@7.21.0

// Seeds a test storage account and Service Bus namespace with sample data for ClearExplorer, signed in with Entra ID.
// Usage: dotnet run seed.cs -- <storage-account> <servicebus-namespace>
using System.Text;
using System.Text.Json;
using Azure.Data.Tables;
using Azure.Identity;
using Azure.Messaging.ServiceBus;
using Azure.Storage.Blobs;
using Azure.Storage.Queues;

if (args.Length != 2)
{
    Console.WriteLine("Usage: dotnet run seed.cs -- <storage-account> <servicebus-namespace>");
    return 1;
}

var (account, ns) = (args[0], args[1]);
var credential = new AzureCliCredential();
var random = new Random(42);
string[] statuses = ["New", "Paid", "Shipped", "Failed"];
string[] customers = [.. Enumerable.Range(1, 10).Select(i => $"customer-{i:00}")];

var orders = new TableClient(new Uri($"https://{account}.table.core.windows.net"), "Orders", credential);
await orders.CreateIfNotExistsAsync();
for (var i = 1; i <= 300; i++)
{
    await orders.UpsertEntityAsync(new TableEntity(customers[i % customers.Length], $"ORD-2026-{i:0000}")
    {
        ["Status"] = statuses[random.Next(statuses.Length)],
        ["Amount"] = Math.Round(random.NextDouble() * 900 + 20, 2),
        ["Currency"] = "EUR",
        ["Items"] = random.Next(1, 9),
        ["CreatedAt"] = DateTimeOffset.UtcNow.AddMinutes(-i * 17),
        ["Channel"] = i % 3 == 0 ? "mobile" : "web",
    });
}

var log = new TableClient(new Uri($"https://{account}.table.core.windows.net"), "IntegrationLog", credential);
await log.CreateIfNotExistsAsync();
for (var i = 0; i < 150; i++)
{
    var at = DateTimeOffset.UtcNow.AddMinutes(-i * 9);
    await log.UpsertEntityAsync(new TableEntity(at.ToString("yyyy-MM-dd"), $"{at:HHmmss}-{i:000}")
    {
        ["Level"] = i % 11 == 0 ? "Error" : i % 5 == 0 ? "Warning" : "Information",
        ["Flow"] = i % 2 == 0 ? "OrderSync" : "InvoiceExport",
        ["Message"] = i % 11 == 0 ? "Partner API returned 503" : "Batch processed",
        ["DurationMs"] = random.Next(40, 2400),
        ["CorrelationId"] = Guid.NewGuid(),
    });
}

var blobs = new BlobServiceClient(new Uri($"https://{account}.blob.core.windows.net"), credential);
var exports = blobs.GetBlobContainerClient("exports");
await exports.CreateIfNotExistsAsync();
foreach (var day in new[] { "2026/12/09", "2026/12/10", "2026/12/11" })
{
    for (var i = 1; i <= 4; i++)
    {
        var body = JsonSerializer.Serialize(new { batch = $"{day}-{i}", orders = Enumerable.Range(1, 5).Select(n => new { id = $"ORD-2026-{n * i:0000}", amount = 10 * n }) }, new JsonSerializerOptions { WriteIndented = true });
        await exports.GetBlobClient($"{day}/orders-{i}.json").UploadAsync(BinaryData.FromString(body), overwrite: true);
    }
}

var archive = blobs.GetBlobContainerClient("archive");
await archive.CreateIfNotExistsAsync();
var bytes = new byte[4096];
random.NextBytes(bytes);
await archive.GetBlobClient("snapshots/backup-2026-12-01.bin").UploadAsync(BinaryData.FromBytes(bytes), overwrite: true);
await archive.GetBlobClient("README.txt").UploadAsync(BinaryData.FromString("Archive of nightly snapshots.\nSeeded by ClearExplorer."), overwrite: true);

var queue = new QueueClient(new Uri($"https://{account}.queue.core.windows.net/email-outbox"), credential, new QueueClientOptions { MessageEncoding = QueueMessageEncoding.Base64 });
await queue.CreateIfNotExistsAsync();
for (var i = 1; i <= 12; i++)
{
    await queue.SendMessageAsync(JsonSerializer.Serialize(new { to = $"{customers[i % 10]}@example.com", template = i % 2 == 0 ? "order-shipped" : "invoice-ready", orderId = $"ORD-2026-{i:0000}" }));
}

await using var bus = new ServiceBusClient($"{ns}.servicebus.windows.net", credential);
await SendAsync("orders", 40, i => new { orderId = $"ORD-2026-{i:0000}", customer = customers[i % 10], amount = 25 * i, currency = "EUR" }, "OrderPlaced");
await SendAsync("invoices", 6, i => new { invoiceId = $"INV-{i:00000}", orderId = $"ORD-2026-{i:0000}" }, "InvoiceRequested");
await SendAsync("events", 25, i => new { eventId = Guid.NewGuid(), type = i % 2 == 0 ? "PaymentCaptured" : "OrderShipped", orderId = $"ORD-2026-{i:0000}" }, "DomainEvent");

await DeadLetterAsync(bus.CreateReceiver("orders"), 8, i => i % 2 == 0 ? ("ValidationFailed", "Amount must be positive") : ("CustomerNotFound", "No customer with this id in CRM"));
await DeadLetterAsync(bus.CreateReceiver("events", "billing"), 5, _ => ("PaymentGatewayTimeout", "Gateway did not answer within 30 s"));

Console.WriteLine($"Seeded {account} and {ns}.");
return 0;

async Task SendAsync(string entity, int count, Func<int, object> body, string subject)
{
    await using var sender = bus.CreateSender(entity);
    for (var i = 1; i <= count; i++)
    {
        var message = new ServiceBusMessage(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(body(i))))
        {
            ContentType = "application/json",
            Subject = subject,
            MessageId = $"{entity}-{i:0000}",
            CorrelationId = Guid.NewGuid().ToString(),
            ApplicationProperties = { ["source"] = "seed", ["tenant"] = "demo" },
        };
        await sender.SendMessageAsync(message);
    }
}

static async Task DeadLetterAsync(ServiceBusReceiver receiver, int count, Func<int, (string Reason, string Description)> why)
{
    await using (receiver)
    {
        for (var done = 0; done < count;)
        {
            foreach (var message in await receiver.ReceiveMessagesAsync(count - done, TimeSpan.FromSeconds(5)))
            {
                var (reason, description) = why(done);
                await receiver.DeadLetterMessageAsync(message, reason, description);
                done++;
            }
        }
    }
}
