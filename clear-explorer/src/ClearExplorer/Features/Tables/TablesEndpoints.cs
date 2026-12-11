using Azure.Core;
using Azure.ResourceManager.CosmosDB;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.Tables;

internal static class TablesEndpoints
{
    public static IEndpointRouteBuilder MapTables(this IEndpointRouteBuilder app)
    {
        MapSource(app, "/api/storage/{account}/tables", TableSource.Storage);
        MapSource(app, "/api/cosmos/{account}/tables", TableSource.Cosmos);
        return app;
    }

    private static void MapSource(IEndpointRouteBuilder app, string prefix, TableSource source)
    {
        var group = app.MapGroup(prefix);
        group.MapGet("/", (string account, string? accountId, bool? refresh, TableBrowser browser, CancellationToken ct) =>
            GetTablesAsync(source, account, accountId, refresh ?? false, browser, ct));
        group.MapGet("/{table}/entities", (string account, string table, [AsParameters] EntityQueryParameters parameters, TableBrowser browser, CancellationToken ct) =>
            QueryAsync(source, account, table, parameters, browser, ct));
    }

    private static async Task<IResult> GetTablesAsync(
        TableSource source, string account, string? accountId, bool refresh, TableBrowser browser, CancellationToken cancellationToken)
    {
        if (Check(source, account) is { } problem)
        {
            return problem;
        }

        var id = CosmosAccountId(accountId, account);
        return Results.Ok(await browser.GetTablesAsync(source, account, id, refresh, cancellationToken));
    }

    // Only an id that names this very Cosmos DB account is used; anything else falls back to the data plane.
    internal static ResourceIdentifier? CosmosAccountId(string? accountId, string account) =>
        ResourceIdentifier.TryParse(accountId, out var id)
        && id is not null
        && id.ResourceType == CosmosDBAccountResource.ResourceType
        && string.Equals(id.Name, account, StringComparison.Ordinal)
            ? id
            : null;

    private static async Task<IResult> QueryAsync(
        TableSource source, string account, string table, EntityQueryParameters parameters, TableBrowser browser, CancellationToken cancellationToken)
    {
        if (Check(source, account) is { } problem)
        {
            return problem;
        }

        var filter = string.IsNullOrWhiteSpace(parameters.Filter)
            ? TableFilterBuilder.Build(new TableQuickFilter(parameters.PartitionKey, parameters.RowKeyPrefix, parameters.From, parameters.To))
            : parameters.Filter;
        var query = new TableQuery(filter, SelectParser.Parse(parameters.Select), parameters.Top ?? 100, parameters.Continuation);
        return Results.Ok(await browser.QueryAsync(source, account, table, query, cancellationToken));
    }

    private static IResult? Check(TableSource source, string account) => source switch
    {
        TableSource.Cosmos when !AzureNames.IsCosmosAccount(account) => ApiProblems.InvalidCosmosAccount(),
        TableSource.Storage when !AzureNames.IsStorageAccount(account) => ApiProblems.InvalidStorageAccount(),
        _ => null,
    };
}
