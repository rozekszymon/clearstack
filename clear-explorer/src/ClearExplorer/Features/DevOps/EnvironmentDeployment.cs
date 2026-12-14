namespace ClearExplorer.Features.DevOps;

/// <summary>The last deployment job that ran against an environment, with the commit of its run.</summary>
internal sealed record EnvironmentDeployment(
    string Pipeline,
    int PipelineId,
    int RunId,
    string? Stage,
    string? Result,
    DateTimeOffset? Finished,
    string? Branch,
    string? Commit,
    Uri? Web);
