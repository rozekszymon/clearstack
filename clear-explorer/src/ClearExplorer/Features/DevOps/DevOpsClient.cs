using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Azure;
using Azure.Core;

namespace ClearExplorer.Features.DevOps;

/// <summary>
/// Calls the Azure DevOps REST API on dev.azure.com with the user's Entra ID token: no personal access token.
/// Redirects are not followed, because an organization that only knows Microsoft accounts answers with a sign-in page.
/// </summary>
internal sealed class DevOpsClient(HttpClient http, TokenCredential credential, DevOpsAccounts accounts)
{
    public const string EntraNotAccepted = "DevOpsEntraNotAccepted";
    public const string NoAccess = "DevOpsNoAccess";
    private static readonly Uri _host = new("https://dev.azure.com/");
    private static readonly string[] _scope = [DevOpsAccounts.Scope];

    /// <summary>GETs <paramref name="path"/> under the organization; the path is built by this app, never taken from the request.</summary>
    public async Task<JsonDocument> GetAsync(string organization, string path, CancellationToken cancellationToken)
    {
        if (!DevOpsNames.IsOrganization(organization))
        {
            throw new ArgumentException("Not a valid Azure DevOps organization name.", nameof(organization));
        }

        var own = await accounts.ForAsync(organization, cancellationToken);
        var token = await (own ?? credential).GetTokenAsync(new TokenRequestContext(_scope), cancellationToken);
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(_host, $"{organization}/{path}"));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Token);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        using var response = await http.SendAsync(request, cancellationToken);
        Check(response);
        return await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
    }

    internal static void Check(HttpResponseMessage response)
    {
        var status = (int)response.StatusCode;
        var html = response.Content.Headers.ContentType?.MediaType?.Contains("html", StringComparison.OrdinalIgnoreCase) == true;
        if (status is >= 300 and < 400 || response.StatusCode == HttpStatusCode.NonAuthoritativeInformation || (response.IsSuccessStatusCode && html))
        {
            throw new RequestFailedException(StatusCodes.Status401Unauthorized, "The organization does not accept Entra ID sign-in.", EntraNotAccepted, null);
        }

        if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
        {
            throw new RequestFailedException(StatusCodes.Status403Forbidden, "Azure DevOps denied access.", NoAccess, null);
        }

        if (!response.IsSuccessStatusCode)
        {
            throw new RequestFailedException(status, $"Azure DevOps returned {status}.");
        }
    }
}
