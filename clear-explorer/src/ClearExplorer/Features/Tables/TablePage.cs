namespace ClearExplorer.Features.Tables;

/// <summary>One page of entities, with the column order the grid shows and the type of each column.</summary>
internal sealed record TablePage(
    IReadOnlyList<string> Columns,
    IReadOnlyDictionary<string, string> Types,
    IReadOnlyList<IReadOnlyDictionary<string, object?>> Rows,
    string? Continuation,
    string? Filter);
