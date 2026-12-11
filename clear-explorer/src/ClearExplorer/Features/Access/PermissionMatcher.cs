namespace ClearExplorer.Features.Access;

/// <summary>
/// Evaluates role permissions the way Azure does: an operation is allowed when an action pattern matches it and
/// no not-action pattern of the same block does. Patterns use * as a wildcard and are case-insensitive.
/// </summary>
internal static class PermissionMatcher
{
    public static bool Allows(IEnumerable<RolePermissions> permissions, string operation, bool isDataAction)
    {
        ArgumentNullException.ThrowIfNull(permissions);
        return permissions.Any(p => isDataAction
            ? p.DataActions.Any(a => Matches(a, operation)) && !p.NotDataActions.Any(a => Matches(a, operation))
            : p.Actions.Any(a => Matches(a, operation)) && !p.NotActions.Any(a => Matches(a, operation)));
    }

    internal static bool Matches(string pattern, string operation)
    {
        var parts = pattern.Split('*');
        if (parts.Length == 1)
        {
            return string.Equals(pattern, operation, StringComparison.OrdinalIgnoreCase);
        }

        if (!operation.StartsWith(parts[0], StringComparison.OrdinalIgnoreCase) || !operation.EndsWith(parts[^1], StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var position = parts[0].Length;
        for (var i = 1; i < parts.Length - 1; i++)
        {
            var found = operation.IndexOf(parts[i], position, StringComparison.OrdinalIgnoreCase);
            if (found < 0)
            {
                return false;
            }

            position = found + parts[i].Length;
        }

        return position <= operation.Length - parts[^1].Length;
    }
}
