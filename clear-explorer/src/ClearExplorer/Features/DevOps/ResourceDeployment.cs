namespace ClearExplorer.Features.DevOps;

/// <summary>
/// A change to one resource made by an app identity, and the pipeline run it came from when that identity is a
/// service connection of a remembered Azure DevOps organization.
/// </summary>
internal sealed record ResourceDeployment(
    DateTimeOffset Time,
    string Operation,
    string AppId,
    string? Organization,
    string? Project,
    string? Connection,
    string? Pipeline,
    int? RunId,
    string? RunNumber,
    string? Branch,
    string? Commit,
    Uri? Web);
