namespace ClearExplorer.Features.AppSettings;

internal enum SettingKind
{
    /// <summary>An ordinary value, shown as is.</summary>
    Plain,

    /// <summary>A Key Vault reference: the reference is shown, the secret stays in the vault.</summary>
    KeyVaultReference,

    /// <summary>Part of an identity-based connection (RBAC, no key), such as <c>__fullyQualifiedNamespace</c>.</summary>
    Identity,

    /// <summary>Looks like a key, password or connection string: masked until revealed.</summary>
    Secret,
}
