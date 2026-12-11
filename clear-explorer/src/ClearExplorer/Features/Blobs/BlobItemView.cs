namespace ClearExplorer.Features.Blobs;

internal sealed record BlobItemView(string Name, long? Size, DateTimeOffset? LastModified, string? ContentType, string? AccessTier);
