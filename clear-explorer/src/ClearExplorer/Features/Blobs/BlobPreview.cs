namespace ClearExplorer.Features.Blobs;

/// <summary>The start of a blob as text, or nothing when it is binary.</summary>
internal sealed record BlobPreview(string Name, long Size, string? ContentType, string? Text, bool Truncated, IReadOnlyDictionary<string, string> Metadata);
