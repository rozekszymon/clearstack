namespace ClearExplorer.Features.DevOps;

/// <summary>An Azure DevOps environment and what was deployed to it last.</summary>
internal sealed record EnvironmentState(int Id, string Name, EnvironmentDeployment? Last);
