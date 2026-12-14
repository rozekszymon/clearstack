namespace ClearExplorer.Features.DevOps;

internal sealed record DevOpsProject(Guid Id, string Name, string? Description, Uri Web);
