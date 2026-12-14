using System.Collections.Concurrent;
using Azure.Core;
using Azure.Identity;

namespace ClearExplorer.Features.DevOps;

/// <summary>
/// An Azure DevOps organization can use its own account, for example a private organization next to a work
/// sign-in. Each one signs in through the browser once, in the organization's own tenant; the account record (no
/// secrets) is kept per organization and the token cache is the OS-protected one of the app.
/// </summary>
internal sealed class DevOpsAccounts(HttpClient http, string folder)
{
    public const string Scope = "499b84ac-1321-427f-aa17-267ca6975798/.default";
    private const string CacheName = "clear-explorer";
    private static readonly Uri _host = new("https://dev.azure.com/");
    private readonly ConcurrentDictionary<string, TokenCredential> _signedIn = new(StringComparer.OrdinalIgnoreCase);

    public static string DefaultFolder =>
        Path.Combine(ClearExplorer.Platform.AppFolder.Path, "devops");

    /// <summary>The organization's own credential, or null when it uses the app's sign-in.</summary>
    public async Task<TokenCredential?> ForAsync(string organization, CancellationToken cancellationToken)
    {
        if (_signedIn.TryGetValue(organization, out var credential))
        {
            return credential;
        }

        var record = await LoadAsync(organization, cancellationToken);
        if (record is null)
        {
            return null;
        }

        return _signedIn.GetOrAdd(organization, _ => Browser(record.TenantId, record));
    }

    /// <summary>Opens the browser for the organization's tenant and remembers the account; returns its user name.</summary>
    public async Task<string> SignInAsync(string organization, CancellationToken cancellationToken)
    {
        var tenant = await TenantOfAsync(organization, cancellationToken);
        var credential = Browser(tenant, record: null);
        var record = await credential.AuthenticateAsync(new TokenRequestContext([Scope]), cancellationToken);
        Directory.CreateDirectory(folder);
        await using (var stream = File.Create(PathOf(organization)))
        {
            await record.SerializeAsync(stream, cancellationToken);
        }

        _signedIn[organization] = Browser(tenant, record);
        return record.Username;
    }

    public void SignOut(string organization)
    {
        _signedIn.TryRemove(organization, out _);
        File.Delete(PathOf(organization));
    }

    public async Task<string?> AccountOfAsync(string organization, CancellationToken cancellationToken) =>
        (await LoadAsync(organization, cancellationToken))?.Username;

    /// <summary>The organization's Entra tenant: dev.azure.com names it on the sign-in redirect of any protected call.</summary>
    private async Task<string> TenantOfAsync(string organization, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(_host, $"{organization}/_apis/projects?api-version=7.1"));
        using var response = await http.SendAsync(request, cancellationToken);
        var tenant = response.Headers.TryGetValues("X-VSS-ResourceTenant", out var values) ? values.FirstOrDefault() : null;
        if (!Guid.TryParse(tenant, out var id) || id == Guid.Empty)
        {
            throw new InvalidOperationException("This organization is not connected to Microsoft Entra ID, or does not exist.");
        }

        return id.ToString();
    }

    private static InteractiveBrowserCredential Browser(string tenant, AuthenticationRecord? record) => new(new InteractiveBrowserCredentialOptions
    {
        TenantId = tenant,
        AuthenticationRecord = record,
        TokenCachePersistenceOptions = new TokenCachePersistenceOptions { Name = CacheName },
    });

    private async Task<AuthenticationRecord?> LoadAsync(string organization, CancellationToken cancellationToken)
    {
        var path = PathOf(organization);
        if (!File.Exists(path))
        {
            return null;
        }

        try
        {
            await using var stream = File.OpenRead(path);
            return await AuthenticationRecord.DeserializeAsync(stream, cancellationToken);
        }
        catch (Exception ex) when (ex is IOException or System.Text.Json.JsonException or InvalidOperationException)
        {
            return null;
        }
    }

    // The name is checked by DevOpsNames before it gets here: letters, digits and hyphens only.
    private string PathOf(string organization) => Path.Combine(folder, $"{organization.ToLowerInvariant()}.json");
}
