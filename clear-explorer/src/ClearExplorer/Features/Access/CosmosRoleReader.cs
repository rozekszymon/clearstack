using System.Net.Http.Headers;
using System.Text.Json;
using Azure.Core;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.Access;

/// <summary>
/// Reads Cosmos DB for Table data-plane role assignments of one user. They are separate from Azure RBAC and the
/// SDK has no client for them yet, so this calls Resource Manager directly.
/// </summary>
internal sealed class CosmosRoleReader(HttpClient http, TokenCredential credential, ListCache cache)
{
    private const string ApiVersion = "2024-12-01-preview";
    private static readonly Uri _management = new("https://management.azure.com");
    private static readonly string[] _armScope = ["https://management.azure.com/.default"];

    public async Task<IReadOnlyList<RoleGrant>> GetAsync(ResourceIdentifier account, string objectId, CancellationToken cancellationToken)
    {
        using var assignments = await GetJsonAsync($"{account}/tableRoleAssignments", cancellationToken);
        var grants = new List<RoleGrant>();
        foreach (var item in assignments.RootElement.GetProperty("value").EnumerateArray())
        {
            var properties = item.GetProperty("properties");
            if (!string.Equals(properties.GetProperty("principalId").GetString(), objectId, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var scope = properties.GetProperty("scope").GetString() ?? string.Empty;
            var absolute = scope is "/" or "" ? account.ToString() : scope;
            var (name, permissions) = await DefinitionAsync(properties.GetProperty("roleDefinitionId").GetString()!, cancellationToken);
            var (label, inherited) = ScopeLabels.Describe(absolute, account);
            grants.Add(new RoleGrant(name, absolute, label, inherited, ViaGroup: false, Conditional: false, AccessPlane.CosmosDataPlane, permissions));
        }

        return grants;
    }

    private Task<(string Name, IReadOnlyList<RolePermissions> Permissions)> DefinitionAsync(string id, CancellationToken cancellationToken) =>
        cache.GetAsync<(string, IReadOnlyList<RolePermissions>)>(
            $"cosmos-roledef:{id}",
            async ct =>
            {
                using var definition = await GetJsonAsync(id, ct);
                var properties = definition.RootElement.GetProperty("properties");
                IReadOnlyList<RolePermissions> permissions =
                [
                    .. properties.GetProperty("permissions").EnumerateArray().Select(p => new RolePermissions(
                        [], [], Strings(p, "dataActions"), Strings(p, "notDataActions"))),
                ];
                return (properties.GetProperty("roleName").GetString() ?? id, permissions);
            },
            refresh: false,
            cancellationToken);

    private async Task<JsonDocument> GetJsonAsync(string path, CancellationToken cancellationToken)
    {
        var token = await credential.GetTokenAsync(new TokenRequestContext(_armScope), cancellationToken);
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(_management, $"{path}?api-version={ApiVersion}"));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Token);
        using var response = await http.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new Azure.RequestFailedException((int)response.StatusCode, $"Cosmos DB role assignments returned {(int)response.StatusCode}.");
        }

        return await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
    }

    private static string[] Strings(JsonElement element, string name) =>
        element.TryGetProperty(name, out var array) ? [.. array.EnumerateArray().Select(a => a.GetString() ?? string.Empty)] : [];
}
