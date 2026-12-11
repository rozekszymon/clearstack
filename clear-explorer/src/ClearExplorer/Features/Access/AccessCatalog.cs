namespace ClearExplorer.Features.Access;

/// <summary>What ClearExplorer needs per resource type. Operations are the ones Azure evaluates, so custom roles count too.</summary>
internal static class AccessCatalog
{
    public const string CosmosDataReaderId = "00000000-0000-0000-0000-000000000001";

    private static readonly AccessCheck[] _storage =
    [
        new("tables", "Query tables", "Microsoft.Storage/storageAccounts/tableServices/tables/entities/read", true, "Storage Table Data Reader"),
        new("blobs", "Browse and download blobs", "Microsoft.Storage/storageAccounts/blobServices/containers/blobs/read", true, "Storage Blob Data Reader"),
        new("queues", "Peek storage queues", "Microsoft.Storage/storageAccounts/queueServices/queues/messages/read", true, "Storage Queue Data Reader"),
    ];

    private static readonly AccessCheck[] _serviceBus =
    [
        new("entities", "See queues, topics and counts", "Microsoft.ServiceBus/namespaces/queues/read", false, "Reader"),
        new("peek", "Peek, purge (receive)", "Microsoft.ServiceBus/namespaces/messages/receive/action", true, "Azure Service Bus Data Receiver"),
        new("send", "Resubmit dead letters (send)", "Microsoft.ServiceBus/namespaces/messages/send/action", true, "Azure Service Bus Data Sender"),
    ];

    private static readonly AccessCheck[] _webSite =
    [
        new("settings", "Read app settings", "Microsoft.Web/sites/config/list/action", false, "Website Contributor"),
    ];

    private static readonly AccessCheck[] _cosmos =
    [
        new("account", "See the account", "Microsoft.DocumentDB/databaseAccounts/read", false, "Reader"),
        new("tables", "Query tables", "Microsoft.DocumentDB/databaseAccounts/tables/containers/entities/read", true, "Cosmos DB Built-in Data Reader", AccessPlane.CosmosDataPlane),
    ];

    public static IReadOnlyList<AccessCheck> For(string resourceType) => resourceType.ToUpperInvariant() switch
    {
        "MICROSOFT.STORAGE/STORAGEACCOUNTS" => _storage,
        "MICROSOFT.SERVICEBUS/NAMESPACES" => _serviceBus,
        "MICROSOFT.WEB/SITES" => _webSite,
        "MICROSOFT.DOCUMENTDB/DATABASEACCOUNTS" => _cosmos,
        _ => [],
    };
}
