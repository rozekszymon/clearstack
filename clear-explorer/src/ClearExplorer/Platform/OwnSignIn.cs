using Azure.Core;
using Azure.Identity;

namespace ClearExplorer.Platform;

/// <summary>
/// ClearExplorer's own browser sign-in, pinned to the tenant and account already signed in. The account record
/// (no secrets) and the token cache (protected by the OS) persist, so the browser opens only the first time.
/// </summary>
internal sealed class OwnSignIn(string recordPath)
{
    public const string CacheName = "clear-explorer";
    private static readonly string[] _armScope = ["https://management.azure.com/.default"];

    public static string DefaultRecordPath =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".clear-explorer", "sign-in.json");

    public async Task<TokenCredential> CreateAsync(string? tenantId, string? loginHint, CancellationToken cancellationToken)
    {
        var record = await LoadAsync(tenantId, loginHint, cancellationToken);
        var credential = new InteractiveBrowserCredential(new InteractiveBrowserCredentialOptions
        {
            TenantId = tenantId,
            LoginHint = loginHint,
            AuthenticationRecord = record,
            TokenCachePersistenceOptions = new TokenCachePersistenceOptions { Name = CacheName },
        });

        if (record is null)
        {
            record = await credential.AuthenticateAsync(new TokenRequestContext(_armScope), cancellationToken);
            await SaveAsync(record, cancellationToken);
        }

        return credential;
    }

    private async Task<AuthenticationRecord?> LoadAsync(string? tenantId, string? loginHint, CancellationToken cancellationToken)
    {
        if (!File.Exists(recordPath))
        {
            return null;
        }

        try
        {
            await using var stream = File.OpenRead(recordPath);
            var record = await AuthenticationRecord.DeserializeAsync(stream, cancellationToken);
            var sameTenant = tenantId is null || string.Equals(record.TenantId, tenantId, StringComparison.OrdinalIgnoreCase);
            var sameUser = loginHint is null || string.Equals(record.Username, loginHint, StringComparison.OrdinalIgnoreCase);
            return sameTenant && sameUser ? record : null;
        }
        catch (Exception ex) when (ex is IOException or System.Text.Json.JsonException or InvalidOperationException)
        {
            return null;
        }
    }

    private async Task SaveAsync(AuthenticationRecord record, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(recordPath)!);
        await using var stream = File.Create(recordPath);
        await record.SerializeAsync(stream, cancellationToken);
    }
}
