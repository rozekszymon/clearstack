namespace ClearExplorer.Features.Tables;

/// <summary>Turns "Status, Amount" into a column list; the keys always come back so rows stay identifiable.</summary>
internal static class SelectParser
{
    private static readonly string[] _keys = ["PartitionKey", "RowKey", "Timestamp"];

    public static IReadOnlyList<string>? Parse(string? select)
    {
        var columns = (select ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(c => c.All(ch => char.IsAsciiLetterOrDigit(ch) || ch == '_'))
            .ToList();
        return columns.Count == 0 ? null : [.. _keys.Concat(columns).Distinct(StringComparer.Ordinal)];
    }
}
