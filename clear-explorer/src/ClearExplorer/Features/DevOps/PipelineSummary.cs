namespace ClearExplorer.Features.DevOps;

internal sealed record PipelineSummary(int Id, string Name, string Folder, PipelineRun? Latest);
