using Azure.Core;
using Azure.Identity;
using ClearExplorer.Configuration;

namespace ClearExplorer.Platform;

/// <summary>
/// Builds the one Entra credential of the app. The Azure CLI comes first so the account of 'az login'
/// (or of AZURE_CONFIG_DIR) wins over an IDE that may be signed in to another tenant.
/// </summary>
internal static class CredentialFactory
{
    public static TokenCredential Create(ClearExplorerOptions options)
    {
        var tenant = string.IsNullOrWhiteSpace(options.Tenant) ? null : options.Tenant;
        return new ChainedTokenCredential(
            new AzureCliCredential(new AzureCliCredentialOptions { TenantId = tenant }),
            new AzureDeveloperCliCredential(new AzureDeveloperCliCredentialOptions { TenantId = tenant }),
            new VisualStudioCredential(new VisualStudioCredentialOptions { TenantId = tenant }),
            new InteractiveBrowserCredential(new InteractiveBrowserCredentialOptions { TenantId = tenant }));
    }
}
