namespace ClearExplorer.Features.ServiceBus;

/// <summary>Outcome of a bulk action. <see cref="NotFound"/> counts selected messages that were no longer there.</summary>
internal sealed record BulkResult(int Processed, int NotFound);
