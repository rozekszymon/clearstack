// Load-test data: one big table, many small tables. Usage:
//   dotnet run bulk.cs -- <table-endpoint> <rows> <extra-tables> [parallel batches]
// e.g. https://<account>.table.core.windows.net 300000 400, or https://<account>.table.cosmos.azure.com 20000 0 2
// (serverless Cosmos DB throttles above a few parallel batches)
#:property PublishAot=false
#:package Azure.Data.Tables@12.13.0
#:package Azure.Identity@1.21.0

using System.Diagnostics;
using Azure.Data.Tables;
using Azure.Identity;

var endpoint = new Uri(args[0]);
var rows = int.Parse(args[1], System.Globalization.CultureInfo.InvariantCulture);
var extraTables = int.Parse(args[2], System.Globalization.CultureInfo.InvariantCulture);
var parallel = args.Length > 3 ? int.Parse(args[3], System.Globalization.CultureInfo.InvariantCulture) : 32;
var service = new TableServiceClient(endpoint, new AzureCliCredential());
var watch = Stopwatch.StartNew();

var big = service.GetTableClient("Telemetry");
// Cosmos DB data-plane RBAC cannot create tables: create them with az cosmosdb table create first.
if (!endpoint.Host.EndsWith(".cosmos.azure.com", StringComparison.Ordinal))
{
    await big.CreateIfNotExistsAsync();
}
string[] devices = [.. Enumerable.Range(1, 300).Select(i => $"device-{i:D3}")];
string[] levels = ["Info", "Info", "Info", "Warning", "Error"];
var start = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
var perDevice = (rows + devices.Length - 1) / devices.Length;
var written = 0;

// Batches of 100 share a partition: one transaction each, many in parallel.
var batches = devices.SelectMany(d => Enumerable.Range(0, (perDevice + 99) / 100).Select(b => (Device: d, Batch: b)));
await Parallel.ForEachAsync(batches, new ParallelOptions { MaxDegreeOfParallelism = parallel }, async (work, ct) =>
{
    var actions = new List<TableTransactionAction>();
    for (var i = work.Batch * 100; i < Math.Min(perDevice, (work.Batch + 1) * 100); i++)
    {
        var at = start.AddMinutes(i * 7 + work.Device.GetHashCode() % 5);
        actions.Add(new TableTransactionAction(TableTransactionActionType.UpsertReplace, new TableEntity(work.Device, $"{at:yyyyMMddHHmmss}-{i:D5}")
        {
            ["Level"] = levels[i % levels.Length],
            ["Temperature"] = 18.0 + (i % 140) / 10.0,
            ["Humidity"] = 30 + i % 50,
            ["Firmware"] = $"2.{i % 7}.{i % 3}",
            ["Message"] = $"Reading {i} from {work.Device}",
            ["ReadAt"] = at,
        }));
    }

    if (actions.Count > 0)
    {
        // Serverless Cosmos DB answers 429 when a burst exceeds its throughput: wait and send the batch again.
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await big.SubmitTransactionAsync(actions, ct);
                break;
            }
            catch (Azure.RequestFailedException ex) when (ex.Status == 429 && attempt < 20)
            {
                await Task.Delay(TimeSpan.FromMilliseconds(250 * attempt), ct);
            }
        }
        var total = Interlocked.Add(ref written, actions.Count);
        if (total % 20000 < actions.Count) Console.WriteLine($"{total:N0} rows · {watch.Elapsed:mm\\:ss}");
    }
});

await Parallel.ForEachAsync(Enumerable.Range(1, extraTables), new ParallelOptions { MaxDegreeOfParallelism = 16 }, async (i, ct) =>
{
    var table = service.GetTableClient($"Tenant{i:D3}Settings");
    await table.CreateIfNotExistsAsync(ct);
    await table.UpsertEntityAsync(new TableEntity("config", "default") { ["Plan"] = i % 3 == 0 ? "Premium" : "Standard" }, cancellationToken: ct);
});

Console.WriteLine($"Done: {written:N0} rows, {extraTables} extra tables in {watch.Elapsed:mm\\:ss}");
