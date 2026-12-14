namespace ClearExplorer.Features.DevOps;

/// <summary>A resource a pipeline run created, changed or deleted, read from the Azure activity log.</summary>
internal sealed record ResourceChange(string ResourceId, string Name, string Type, string ResourceGroup, string Operation, DateTimeOffset Time, string Connection);
