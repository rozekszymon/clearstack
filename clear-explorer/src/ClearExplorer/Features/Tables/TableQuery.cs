namespace ClearExplorer.Features.Tables;

/// <summary>One page request: the OData filter, the columns to return (all when empty), the page size and where to continue.</summary>
internal sealed record TableQuery(string? Filter, IReadOnlyList<string>? Select, int Top, string? Continuation);
