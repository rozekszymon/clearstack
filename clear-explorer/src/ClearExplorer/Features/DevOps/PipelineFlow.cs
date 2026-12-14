namespace ClearExplorer.Features.DevOps;

/// <summary>
/// Where each commit of a pipeline got to: its stages in order, the recent runs with each stage's result, and per
/// stage the newest run that passed it, so a view can show what runs on dev and what is still waiting for prd.
/// </summary>
internal sealed record PipelineFlow(IReadOnlyList<string> Stages, IReadOnlyList<FlowRun> Runs, IReadOnlyList<FlowStage> Current);
