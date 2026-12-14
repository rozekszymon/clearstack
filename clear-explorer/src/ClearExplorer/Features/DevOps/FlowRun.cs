namespace ClearExplorer.Features.DevOps;

/// <summary>One run and the result of each stage, by stage name; a stage that did not run is absent.</summary>
internal sealed record FlowRun(PipelineRun Run, IReadOnlyDictionary<string, string> Results);
