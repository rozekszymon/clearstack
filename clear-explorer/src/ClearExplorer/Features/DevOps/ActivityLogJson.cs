using System.Globalization;
using System.Text.Json;
using Azure.Core;

namespace ClearExplorer.Features.DevOps;

/// <summary>
/// Turns activity log events into resource changes. A pipeline's events are told apart by the <c>appid</c> claim:
/// the application id of the service connection's identity.
/// </summary>
internal static class ActivityLogJson
{
    public static IEnumerable<ResourceChange> Changes(JsonElement root, IReadOnlyDictionary<string, string> connectionsByAppId)
    {
        if (!root.TryGetProperty("value", out var events) || events.ValueKind != JsonValueKind.Array)
        {
            yield break;
        }

        foreach (var e in events.EnumerateArray())
        {
            var appId = e.TryGetProperty("claims", out var claims) && claims.ValueKind == JsonValueKind.Object && claims.TryGetProperty("appid", out var id) ? id.GetString() : null;
            var operation = Value(e, "operationName")?.Split('/')[^1];
            if (appId is null || !connectionsByAppId.TryGetValue(appId, out var connection)
                || !string.Equals(Value(e, "status"), "Succeeded", StringComparison.Ordinal)
                || operation is not ("write" or "delete")
                || !e.TryGetProperty("resourceId", out var rid) || !ResourceIdentifier.TryParse(rid.GetString(), out var resource) || resource is null
                || resource.ResourceType == "Microsoft.Resources/deployments"
                || !DateTimeOffset.TryParse(e.GetProperty("eventTimestamp").GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var time))
            {
                continue;
            }

            yield return new ResourceChange(resource.ToString(), resource.Name, resource.ResourceType.ToString(), resource.ResourceGroupName ?? string.Empty, operation, time, connection);
        }
    }

    /// <summary>
    /// Changes to one resource made by app identities (pipelines, automation), newest first: writes, deletes and
    /// actions other than reading keys or lists. Changes by people are left out.
    /// </summary>
    public static IEnumerable<(string AppId, string Operation, DateTimeOffset Time)> AppChanges(JsonElement root)
    {
        if (!root.TryGetProperty("value", out var events) || events.ValueKind != JsonValueKind.Array)
        {
            yield break;
        }

        foreach (var e in events.EnumerateArray())
        {
            if (!e.TryGetProperty("claims", out var claims) || claims.ValueKind != JsonValueKind.Object
                || !claims.TryGetProperty("appid", out var app) || app.GetString() is not { Length: > 0 } appId
                || claims.TryGetProperty(UpnClaim, out _) || claims.TryGetProperty("name", out _)
                || !string.Equals(Value(e, "status"), "Succeeded", StringComparison.Ordinal)
                || Value(e, "operationName") is not { } operation
                || operation.Contains("/list", StringComparison.OrdinalIgnoreCase) || operation.EndsWith("/read", StringComparison.OrdinalIgnoreCase)
                || operation.StartsWith("Microsoft.Authorization/policies/", StringComparison.OrdinalIgnoreCase)
                || !DateTimeOffset.TryParse(e.GetProperty("eventTimestamp").GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var time))
            {
                continue;
            }

            yield return (appId, operation, time);
        }
    }

    private const string UpnClaim = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/upn";

    /// <summary>One line per resource: its last change, so a delete after a write wins.</summary>
    public static IReadOnlyList<ResourceChange> Latest(IEnumerable<ResourceChange> changes) =>
    [
        .. changes.GroupBy(c => c.ResourceId, StringComparer.OrdinalIgnoreCase)
            .Select(g => g.MaxBy(c => c.Time)!)
            .OrderBy(c => c.ResourceGroup, StringComparer.OrdinalIgnoreCase).ThenBy(c => c.Type, StringComparer.OrdinalIgnoreCase).ThenBy(c => c.Name, StringComparer.OrdinalIgnoreCase),
    ];

    public static string? NextLink(JsonElement root) =>
        root.TryGetProperty("nextLink", out var next) && next.ValueKind == JsonValueKind.String ? next.GetString() : null;

    private static string? Value(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Object && v.TryGetProperty("value", out var s) ? s.GetString() : null;
}
