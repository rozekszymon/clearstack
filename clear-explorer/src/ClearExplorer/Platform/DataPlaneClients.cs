using System.Collections.Concurrent;
using Azure.Core;
using Azure.Data.Tables;
using Azure.Messaging.ServiceBus;
using Azure.Storage.Blobs;
using Azure.Storage.Queues;

namespace ClearExplorer.Platform;

/// <summary>One long-lived SDK client per account or namespace, all signed in with the same Entra credential.</summary>
internal sealed class DataPlaneClients(TokenCredential credential) : IAsyncDisposable
{
    private readonly ConcurrentDictionary<string, TableServiceClient> _tables = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, TableServiceClient> _cosmosTables = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, BlobServiceClient> _blobs = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, QueueServiceClient> _queues = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, ServiceBusClient> _serviceBus = new(StringComparer.OrdinalIgnoreCase);

    public TableServiceClient Tables(string account) =>
        _tables.GetOrAdd(account, a => new TableServiceClient(AzureNames.TableEndpoint(a), credential));

    public TableServiceClient CosmosTables(string account) =>
        _cosmosTables.GetOrAdd(account, a => new TableServiceClient(AzureNames.CosmosTableEndpoint(a), credential));

    public BlobServiceClient Blobs(string account) =>
        _blobs.GetOrAdd(account, a => new BlobServiceClient(AzureNames.BlobEndpoint(a), credential));

    public QueueServiceClient Queues(string account) =>
        _queues.GetOrAdd(account, a => new QueueServiceClient(AzureNames.QueueEndpoint(a), credential));

    public ServiceBusClient ServiceBus(string ns) =>
        _serviceBus.GetOrAdd(ns, n => new ServiceBusClient(AzureNames.ServiceBusHost(n), credential));

    /// <summary>Drops every client: each SDK client keeps its token until close to expiry, so new roles need new clients.</summary>
    public async Task ResetAsync()
    {
        _tables.Clear();
        _cosmosTables.Clear();
        _blobs.Clear();
        _queues.Clear();
        var serviceBus = _serviceBus.Values.ToList();
        _serviceBus.Clear();
        foreach (var client in serviceBus)
        {
            await client.DisposeAsync();
        }
    }

    public async ValueTask DisposeAsync() => await ResetAsync();
}
