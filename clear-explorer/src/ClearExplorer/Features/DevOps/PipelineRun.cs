namespace ClearExplorer.Features.DevOps;

/// <summary>One run of a pipeline. <see cref="Result"/> is empty while it still runs.</summary>
internal sealed record PipelineRun(
    int Id,
    string Number,
    string Status,
    string? Result,
    string? Branch,
    string? Commit,
    string? RequestedBy,
    DateTimeOffset? Queued,
    DateTimeOffset? Started,
    DateTimeOffset? Finished,
    Uri? Web,
    string? Message = null,
    string? Reason = null);
