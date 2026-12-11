using Azure.Core;
using Azure.Data.Tables;
using Azure.ResourceManager;
using Azure.ResourceManager.CosmosDB;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.Tables;

/// <summary>
/// Reads tables: Storage Table Data Reader on storage accounts, Cosmos DB Built-in Data Reader on Cosmos DB for
/// Table. Results always come one page at a time, so a table of any size costs one page per request.
/// </summary>
internal sealed class TableBrowser(DataPlaneClients clients, ArmClients arms, ListCache cache)
{
    public const int MaxPageSize = 1000;

    /// <summary>
    /// Lists tables. Cosmos DB answers an empty list instead of 403 when the data role is missing, so its tables
    /// come from Resource Manager when the account id is known: Reader is enough, and a missing data role then
    /// surfaces where it matters, on the first query.
    /// </summary>
    public Task<IReadOnlyList<string>> GetTablesAsync(TableSource source, string account, ResourceIdentifier? accountId, bool refresh, CancellationToken cancellationToken) =>
        cache.GetAsync<IReadOnlyList<string>>(
            $"tables:{source}:{account}",
            async ct =>
            {
                var names = source == TableSource.Cosmos && accountId is not null
                    ? await arms.Current.GetCosmosDBAccountResource(accountId).GetCosmosDBTables().GetAllAsync(ct).Select(t => t.Data.Name).ToListAsync(ct)
                    : await Service(source, account).QueryAsync(cancellationToken: ct).Select(t => t.Name).ToListAsync(ct);
                return [.. names.Order(StringComparer.OrdinalIgnoreCase)];
            },
            refresh,
            cancellationToken);

    public async Task<TablePage> QueryAsync(TableSource source, string account, string table, TableQuery query, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(query);
        var pageSize = Math.Clamp(query.Top, 1, MaxPageSize);
        var client = Service(source, account).GetTableClient(table);
        var pages = client.QueryAsync<TableEntity>(query.Filter, pageSize, query.Select, cancellationToken).AsPages(query.Continuation, pageSize);

        var page = await pages.FirstOrDefaultAsync(cancellationToken);
        if (page is null)
        {
            return new TablePage([], new Dictionary<string, string>(StringComparer.Ordinal), [], null, query.Filter);
        }

        var (columns, types, rows) = TableEntityConverter.Convert(page.Values);
        return new TablePage(columns, types, rows, page.ContinuationToken, query.Filter);
    }

    private TableServiceClient Service(TableSource source, string account) =>
        source == TableSource.Cosmos ? clients.CosmosTables(account) : clients.Tables(account);
}
