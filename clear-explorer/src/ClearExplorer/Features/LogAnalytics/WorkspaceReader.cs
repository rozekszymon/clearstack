using System.Net.Http.Headers;
using System.Text.Json;
using Azure;
using Azure.Core;

namespace ClearExplorer.Features.LogAnalytics;

internal sealed class WorkspaceReader(HttpClient http, TokenCredential credential)
{
    private static readonly Uri _arm = new("https://management.azure.com/");
    private static readonly Uri _logs = new("https://api.loganalytics.azure.com/");

    public async Task<IReadOnlyList<Workspace>> ListAsync(Guid subscription, CancellationToken cancellationToken)
    {
        var workspaces = new List<Workspace>();
        Uri? next = new(_arm, $"subscriptions/{subscription}/providers/Microsoft.OperationalInsights/workspaces?api-version=2026-03-01");
        while (next is not null)
        {
            if (!_arm.IsBaseOf(next))
            {
                throw new InvalidOperationException("Unexpected workspace listing host.");
            }

            using var request = new HttpRequestMessage(HttpMethod.Get, next);
            using var page = await SendAsync(request, _arm, cancellationToken);
            var root = page.RootElement;
            foreach (var item in root.GetProperty("value").EnumerateArray())
            {
                if (item.GetProperty("properties").TryGetProperty("customerId", out var id) && id.TryGetGuid(out var workspace))
                {
                    workspaces.Add(new(workspace, item.GetProperty("name").GetString()!, item.GetProperty("id").GetString()!));
                }
            }

            next = root.TryGetProperty("nextLink", out var link) && Uri.TryCreate(link.GetString(), UriKind.Absolute, out var uri) ? uri : null;
        }

        return workspaces.OrderBy(w => w.Name, StringComparer.OrdinalIgnoreCase).ToArray();
    }

    // Keep requests read-only, bounded and independent of pipeline-supplied strings.
    internal static string? Query(string source, bool includeMessages = false)
    {
        var projection = source switch
        {
            "activity" => "AzureActivity | project TimeGenerated, Status=ActivityStatusValue, Resource=ResourceGroup, Operation=OperationNameValue",
            "exceptions" => "AppExceptions | project TimeGenerated, Status=ExceptionType, Resource=AppRoleName",
            "traces" => "AppTraces | project TimeGenerated, Status=tostring(SeverityLevel), Resource=AppRoleName",
            "requests" => "AppRequests | project TimeGenerated, Status=ResultCode, Resource=AppRoleName",
            _ => null,
        };
        if (projection is null)
        {
            return null;
        }

        var message = includeMessages ? source switch
        {
            "exceptions" => ", Message=substring(OuterMessage, 0, 2048)",
            "traces" => ", Message=substring(Message, 0, 2048)",
            "requests" => ", Message=substring(Name, 0, 2048)",
            _ => string.Empty,
        } : string.Empty;
        return projection + message + " | top 200 by TimeGenerated desc";
    }

    public async Task<JsonElement> EventsAsync(Guid workspace, string query, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(_logs, $"v1/workspaces/{workspace}/query"))
        {
            Content = JsonContent.Create(new { query, timespan = string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{from.UtcDateTime:O}/{to.UtcDateTime:O}") }),
        };
        using var result = await SendAsync(request, _logs, cancellationToken);
        if (result.RootElement.TryGetProperty("error", out _))
        {
            throw new RequestFailedException(502, "Log Analytics returned incomplete results.");
        }

        return result.RootElement.GetProperty("tables")[0].GetProperty("rows").Clone();
    }

    private async Task<JsonDocument> SendAsync(HttpRequestMessage request, Uri audience, CancellationToken cancellationToken)
    {
        var token = await credential.GetTokenAsync(new TokenRequestContext([new Uri(audience, ".default").AbsoluteUri]), cancellationToken);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Token);
        using var response = await http.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new RequestFailedException((int)response.StatusCode, "Workspace request failed.");
        }

        return await response.Content.ReadFromJsonAsync<JsonDocument>(cancellationToken) ?? throw new JsonException();
    }
}
