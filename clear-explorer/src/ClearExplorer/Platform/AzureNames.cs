using System.Text.RegularExpressions;

namespace ClearExplorer.Platform;

/// <summary>
/// Name rules of the Azure services this app calls. A host name is only ever built from a name that passed
/// these checks, so a request cannot point the app's token at another host.
/// </summary>
internal static partial class AzureNames
{
    public static bool IsStorageAccount(string? name) => name is not null && StorageAccountPattern().IsMatch(name);

    public static bool IsCosmosAccount(string? name) => name is not null && CosmosAccountPattern().IsMatch(name);

    public static bool IsServiceBusNamespace(string? name) => name is not null && ServiceBusNamespacePattern().IsMatch(name);

    public static Uri TableEndpoint(string account) => new($"https://{account}.table.core.windows.net");

    public static Uri CosmosTableEndpoint(string account) => new($"https://{account}.table.cosmos.azure.com");

    public static Uri BlobEndpoint(string account) => new($"https://{account}.blob.core.windows.net");

    public static Uri QueueEndpoint(string account) => new($"https://{account}.queue.core.windows.net");

    public static string ServiceBusHost(string ns) => $"{ns}.servicebus.windows.net";

    [GeneratedRegex("^[a-z0-9]{3,24}$", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    private static partial Regex StorageAccountPattern();

    [GeneratedRegex("^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    private static partial Regex CosmosAccountPattern();

    [GeneratedRegex("^[A-Za-z][A-Za-z0-9-]{4,48}[A-Za-z0-9]$", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    private static partial Regex ServiceBusNamespacePattern();
}
