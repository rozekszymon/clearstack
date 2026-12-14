namespace ClearExplorer.Features.DevOps;

/// <summary>An Azure Resource Manager service connection: the identity a pipeline deploys with.</summary>
internal sealed record ServiceConnection(string Name, string AppId, string? SubscriptionId);
