using System.Text.Json;
using ClearExplorer.Features.DevOps;

namespace ClearExplorer.Tests.Features.DevOps;

public sealed class ActivityLogJsonTests
{
    private const string AppId = "11111111-1111-1111-1111-111111111111";
    private const string Rg = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-shop-dev";
    private static readonly Dictionary<string, string> _connections = new(StringComparer.OrdinalIgnoreCase) { [AppId] = "sc-shop-dev" };

    private static string Event(string resourceId, string operation, string status = "Succeeded", string appId = AppId, string time = "2026-12-14T10:01:00Z") =>
        $$"""{"claims":{"appid":"{{appId}}"},"operationName":{"value":"{{operation}}"},"status":{"value":"{{status}}"},"resourceId":"{{resourceId}}","eventTimestamp":"{{time}}"}""";

    private static JsonElement Page(params string[] events) => JsonElement.Parse($$"""{"value":[{{string.Join(',', events)}}]}""");

    [Fact]
    public void Changes_KeepsSucceededWritesAndDeletesOfKnownConnections()
    {
        var changes = ActivityLogJson.Changes(Page(
            Event($"{Rg}/providers/Microsoft.Web/sites/func-shop", "Microsoft.Web/sites/write"),
            Event($"{Rg}/providers/Microsoft.Web/sites/func-shop", "Microsoft.Web/sites/write", status: "Started"),
            Event($"{Rg}/providers/Microsoft.Storage/storageAccounts/stshop", "Microsoft.Storage/storageAccounts/listKeys/action"),
            Event($"{Rg}/providers/Microsoft.ServiceBus/namespaces/sb-shop", "Microsoft.ServiceBus/namespaces/delete"),
            Event($"{Rg}/providers/Microsoft.Web/sites/other", "Microsoft.Web/sites/write", appId: "22222222-2222-2222-2222-222222222222"),
            Event($"{Rg}/providers/Microsoft.Resources/deployments/main", "Microsoft.Resources/deployments/write")), _connections).ToList();

        Assert.Equal(["func-shop", "sb-shop"], changes.Select(c => c.Name), StringComparer.Ordinal);
        Assert.Equal(["write", "delete"], changes.Select(c => c.Operation), StringComparer.Ordinal);
        Assert.All(changes, c => Assert.Equal(("rg-shop-dev", "sc-shop-dev"), (c.ResourceGroup, c.Connection)));
    }

    [Fact]
    public void Latest_OneLinePerResource_LastChangeWins()
    {
        var site = $"{Rg}/providers/Microsoft.Web/sites/func-shop";
        var latest = ActivityLogJson.Latest(ActivityLogJson.Changes(Page(
            Event(site, "Microsoft.Web/sites/write", time: "2026-12-14T10:01:00Z"),
            Event(site.ToUpperInvariant().Replace("SUBSCRIPTIONS", "subscriptions", StringComparison.Ordinal), "Microsoft.Web/sites/delete", time: "2026-12-14T10:05:00Z")), _connections));

        Assert.Equal("delete", Assert.Single(latest).Operation);
    }

    [Fact]
    public void Changes_NoValue_IsEmpty() => Assert.Empty(ActivityLogJson.Changes(JsonElement.Parse("{}"), _connections));

    [Fact]
    public void AzureConnections_OnlyAzureRmWithAnIdentity()
    {
        var connections = DevOpsJson.AzureConnections(JsonElement.Parse("""
            {"value":[
              {"name":"sc-shop-dev","type":"azurerm","authorization":{"scheme":"WorkloadIdentityFederation","parameters":{"serviceprincipalid":"11111111-1111-1111-1111-111111111111"}},"data":{"subscriptionId":"00000000-0000-0000-0000-000000000001"}},
              {"name":"github","type":"github","authorization":{"parameters":{}}},
              {"name":"broken","type":"azurerm","authorization":{"parameters":{}}}]}
            """));

        Assert.Equal(new ServiceConnection("sc-shop-dev", AppId, "00000000-0000-0000-0000-000000000001"), Assert.Single(connections));
    }

    [Fact]
    public void AppChanges_SkipsPeopleReadsAndFailures()
    {
        using var json = JsonDocument.Parse("""
            { "value": [
              { "claims": { "appid": "pipeline-app" }, "status": { "value": "Succeeded" }, "operationName": { "value": "Microsoft.Web/sites/write" }, "eventTimestamp": "2026-12-14T10:00:00Z" },
              { "claims": { "appid": "portal-app", "name": "A person" }, "status": { "value": "Succeeded" }, "operationName": { "value": "Microsoft.Web/sites/write" }, "eventTimestamp": "2026-12-14T10:01:00Z" },
              { "claims": { "appid": "pipeline-app" }, "status": { "value": "Succeeded" }, "operationName": { "value": "Microsoft.Web/sites/config/list/action" }, "eventTimestamp": "2026-12-14T10:02:00Z" },
              { "claims": { "appid": "pipeline-app" }, "status": { "value": "Failed" }, "operationName": { "value": "Microsoft.Web/sites/write" }, "eventTimestamp": "2026-12-14T10:03:00Z" }
            ] }
            """);

        var changes = ActivityLogJson.AppChanges(json.RootElement).ToList();

        var change = Assert.Single(changes);
        Assert.Equal("pipeline-app", change.AppId);
        Assert.Equal("Microsoft.Web/sites/write", change.Operation);
    }
}
