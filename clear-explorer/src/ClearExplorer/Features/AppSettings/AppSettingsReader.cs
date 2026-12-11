using Azure.Core;
using Azure.ResourceManager;
using Azure.ResourceManager.AppService;

using ClearExplorer.Platform;

namespace ClearExplorer.Features.AppSettings;

/// <summary>
/// Reads app settings through Resource Manager. Listing settings is an action
/// (Microsoft.Web/sites/config/list/action), so Reader is not enough: see docs/rbac.md.
/// </summary>
internal sealed class AppSettingsReader(ArmClients arms)
{
    public async Task<IReadOnlyList<AppSettingView>> GetAsync(ResourceIdentifier siteId, CancellationToken cancellationToken)
    {
        var settings = await ReadAsync(siteId, cancellationToken);
        return
        [
            .. settings
                .OrderBy(s => s.Key, StringComparer.OrdinalIgnoreCase)
                .Select(s =>
                {
                    var kind = SettingClassifier.Classify(s.Key, s.Value);
                    var masked = kind == SettingKind.Secret;
                    return new AppSettingView(s.Key, masked ? null : s.Value, kind, masked);
                }),
        ];
    }

    public async Task<string?> RevealAsync(ResourceIdentifier siteId, string name, CancellationToken cancellationToken)
    {
        var settings = await ReadAsync(siteId, cancellationToken);
        return settings.TryGetValue(name, out var value) ? value : null;
    }

    private async Task<IDictionary<string, string>> ReadAsync(ResourceIdentifier siteId, CancellationToken cancellationToken)
    {
        var site = arms.Current.GetWebSiteResource(siteId);
        var response = await site.GetApplicationSettingsAsync(cancellationToken);
        return response.Value.Properties;
    }
}
