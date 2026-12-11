namespace ClearExplorer.Features.Tables;

/// <summary>The form fields of the table query bar; empty fields are left out of the filter.</summary>
internal sealed record TableQuickFilter(string? PartitionKey, string? RowKeyPrefix, DateTimeOffset? From, DateTimeOffset? To);
