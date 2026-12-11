namespace ClearExplorer.Features.Blobs;

/// <summary>One level of a container: virtual folders under the prefix and the blobs directly in it.</summary>
internal sealed record BlobListing(string Prefix, IReadOnlyList<string> Folders, IReadOnlyList<BlobItemView> Blobs, string? Continuation);
