namespace ClearExplorer.Features.ServiceBus;

internal sealed record EntityCounts(long Active, long DeadLetter, long Scheduled, long TransferDeadLetter);
