namespace ClearExplorer.Features.AppSettings;

/// <summary>Sorts app settings so secrets are masked and identity-based connections stand out.</summary>
internal static class SettingClassifier
{
    private const string KeyVaultPrefix = "@Microsoft.KeyVault(";

    private static readonly string[] _identitySuffixes =
    [
        "__fullyQualifiedNamespace", "__serviceUri", "__blobServiceUri", "__queueServiceUri", "__tableServiceUri",
        "__accountName", "__credential", "__clientId", "__endpoint",
    ];

    private static readonly string[] _secretNameParts = ["key", "secret", "password", "pwd", "token", "connectionstring", "sas", "credential"];

    private static readonly string[] _secretValueParts = ["AccountKey=", "SharedAccessKey=", "SharedAccessSignature=", "sig=", "Password=", "pwd="];

    public static SettingKind Classify(string name, string? value)
    {
        ArgumentNullException.ThrowIfNull(name);
        if (value is not null && value.StartsWith(KeyVaultPrefix, StringComparison.OrdinalIgnoreCase))
        {
            return SettingKind.KeyVaultReference;
        }

        if (value is not null && _secretValueParts.Any(p => value.Contains(p, StringComparison.OrdinalIgnoreCase)))
        {
            return SettingKind.Secret;
        }

        if (_identitySuffixes.Any(s => name.EndsWith(s, StringComparison.OrdinalIgnoreCase)))
        {
            return SettingKind.Identity;
        }

        var compact = name.Replace("_", string.Empty, StringComparison.Ordinal);
        return _secretNameParts.Any(p => compact.Contains(p, StringComparison.OrdinalIgnoreCase)) ? SettingKind.Secret : SettingKind.Plain;
    }
}
