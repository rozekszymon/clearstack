namespace ClearExplorer.Features.DevOps;

internal sealed record RunStage(string Name, string State, string? Result, DateTimeOffset? Started, DateTimeOffset? Finished);
