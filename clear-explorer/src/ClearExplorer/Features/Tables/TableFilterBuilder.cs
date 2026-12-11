using Azure.Data.Tables;

namespace ClearExplorer.Features.Tables;

/// <summary>Builds an OData table filter from the query bar, with every value escaped by the SDK.</summary>
internal static class TableFilterBuilder
{
    public static string? Build(TableQuickFilter quick)
    {
        ArgumentNullException.ThrowIfNull(quick);
        var clauses = new List<string>();

        if (!string.IsNullOrEmpty(quick.PartitionKey))
        {
            clauses.Add(TableClient.CreateQueryFilter($"PartitionKey eq {quick.PartitionKey}"));
        }

        if (!string.IsNullOrEmpty(quick.RowKeyPrefix))
        {
            clauses.Add(TableClient.CreateQueryFilter($"RowKey ge {quick.RowKeyPrefix} and RowKey lt {PrefixUpperBound(quick.RowKeyPrefix)}"));
        }

        if (quick.From is { } from)
        {
            clauses.Add(TableClient.CreateQueryFilter($"Timestamp ge {from.ToUniversalTime()}"));
        }

        if (quick.To is { } to)
        {
            clauses.Add(TableClient.CreateQueryFilter($"Timestamp lt {to.ToUniversalTime()}"));
        }

        return clauses.Count == 0 ? null : string.Join(" and ", clauses);
    }

    /// <summary>The smallest string above every string that starts with the prefix ("abc" gives "abd").</summary>
    internal static string PrefixUpperBound(string prefix)
    {
        var last = prefix[^1];
        return last == char.MaxValue ? prefix + char.MinValue : string.Concat(prefix.AsSpan(0, prefix.Length - 1), ((char)(last + 1)).ToString());
    }
}
