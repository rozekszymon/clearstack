using System.Text.RegularExpressions;

namespace ClearExplorer.Features.DevOps;

/// <summary>Azure DevOps organization names: the only part of a dev.azure.com URL that comes from the user.</summary>
internal static partial class DevOpsNames
{
    public static bool IsOrganization(string? name) => name is not null && OrganizationPattern().IsMatch(name);

    [GeneratedRegex("^[A-Za-z0-9](?:[A-Za-z0-9-]{0,48}[A-Za-z0-9])?$", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    private static partial Regex OrganizationPattern();
}
