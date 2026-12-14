namespace ClearExplorer.Features.Session;

/// <summary>Links the desktop app may hand to the default browser: https on Microsoft hosts the UI links to.</summary>
internal static class ExternalLinks
{
    private static readonly string[] _hosts = ["portal.azure.com", "learn.microsoft.com", "dev.azure.com"];

    public static bool IsAllowed(string? url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri)
        && string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.Ordinal)
        && uri.IsDefaultPort
        && string.IsNullOrEmpty(uri.UserInfo)
        && _hosts.Contains(uri.Host, StringComparer.OrdinalIgnoreCase);
}
