namespace ClearExplorer.Features.DevOps;

internal sealed record DevOpsRepository(Guid Id, string Name, string? DefaultBranch, long Size, bool Disabled, Uri? Web);
