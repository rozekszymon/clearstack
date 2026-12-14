namespace ClearExplorer.Features.DevOps;

/// <summary>The newest run that passed a stage, and how many newer runs passed the stage before it but not this one.</summary>
internal sealed record FlowStage(string Stage, PipelineRun? Run, int Behind);
