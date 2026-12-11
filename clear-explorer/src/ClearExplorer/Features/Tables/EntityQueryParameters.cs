namespace ClearExplorer.Features.Tables;

/// <summary>Query string of the entities endpoint.</summary>
internal sealed record EntityQueryParameters(
    string? Filter,
    string? PartitionKey,
    string? RowKeyPrefix,
    DateTimeOffset? From,
    DateTimeOffset? To,
    string? Select,
    int? Top,
    string? Continuation);
