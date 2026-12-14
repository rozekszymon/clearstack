using System.Globalization;
using System.Net.Http.Headers;
using System.Text.Json;
using Azure;
using Azure.Core;

namespace ClearExplorer.Features.DevOps;

/// <summary>Reads subscription activity log events through Resource Manager (Reader on the subscription is enough).</summary>
internal sealed class ActivityLogReader(HttpClient http, TokenCredential credential)
{
    private const int MaxPages = 25;
    private static readonly Uri _management = new("https://management.azure.com/");
    private static readonly string[] _armScope = ["https://management.azure.com/.default"];

    public async Task<IReadOnlyList<ResourceChange>> ChangesAsync(
        Guid subscriptionId, DateTimeOffset from, DateTimeOffset to, IReadOnlyDictionary<string, string> connectionsByAppId, CancellationToken cancellationToken)
    {
        var filter = string.Create(CultureInfo.InvariantCulture, $"eventTimestamp ge '{from.UtcDateTime:O}' and eventTimestamp le '{to.UtcDateTime:O}'");
        Uri? next = new(_management,
            $"subscriptions/{subscriptionId}/providers/Microsoft.Insights/eventtypes/management/values?api-version=2015-04-01" +
            $"&$filter={Uri.EscapeDataString(filter)}&$select={Uri.EscapeDataString("claims,operationName,resourceId,status,eventTimestamp")}");
        var changes = new List<ResourceChange>();
        for (var page = 0; next is not null && page < MaxPages; page++)
        {
            using var json = await GetAsync(next, cancellationToken);
            changes.AddRange(ActivityLogJson.Changes(json.RootElement, connectionsByAppId));
            next = ActivityLogJson.NextLink(json.RootElement) is { } link && Uri.TryCreate(link, UriKind.Absolute, out var uri)
                && string.Equals(uri.Host, _management.Host, StringComparison.OrdinalIgnoreCase) ? uri : null;
        }

        return ActivityLogJson.Latest(changes);
    }

    /// <summary>Changes to one resource by app identities in the last <paramref name="days"/> days, newest first.</summary>
    public async Task<IReadOnlyList<(string AppId, string Operation, DateTimeOffset Time)>> AppChangesAsync(
        ResourceIdentifier resource, DateTimeOffset now, int days, CancellationToken cancellationToken)
    {
        var filter = string.Create(CultureInfo.InvariantCulture,
            $"eventTimestamp ge '{now.AddDays(-days).UtcDateTime:O}' and eventTimestamp le '{now.UtcDateTime:O}' and resourceUri eq '{resource}'");
        Uri? next = new(_management,
            $"subscriptions/{resource.SubscriptionId}/providers/Microsoft.Insights/eventtypes/management/values?api-version=2015-04-01" +
            $"&$filter={Uri.EscapeDataString(filter)}&$select={Uri.EscapeDataString("claims,operationName,status,eventTimestamp")}");
        var changes = new List<(string, string, DateTimeOffset)>();
        for (var page = 0; next is not null && page < MaxPages; page++)
        {
            using var json = await GetAsync(next, cancellationToken);
            changes.AddRange(ActivityLogJson.AppChanges(json.RootElement));
            next = ActivityLogJson.NextLink(json.RootElement) is { } link && Uri.TryCreate(link, UriKind.Absolute, out var uri)
                && string.Equals(uri.Host, _management.Host, StringComparison.OrdinalIgnoreCase) ? uri : null;
        }

        return [.. changes.OrderByDescending(c => c.Item3)];
    }

    private async Task<JsonDocument> GetAsync(Uri uri, CancellationToken cancellationToken)
    {
        var token = await credential.GetTokenAsync(new TokenRequestContext(_armScope), cancellationToken);
        using var request = new HttpRequestMessage(HttpMethod.Get, uri);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Token);
        using var response = await http.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new RequestFailedException((int)response.StatusCode, $"Activity log returned {(int)response.StatusCode}.");
        }

        return await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
    }
}
