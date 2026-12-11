namespace ClearExplorer.Features.Queues;

internal sealed record QueueMessageView(string Id, DateTimeOffset? InsertedOn, DateTimeOffset? ExpiresOn, long DequeueCount, string Body, bool WasBase64);
