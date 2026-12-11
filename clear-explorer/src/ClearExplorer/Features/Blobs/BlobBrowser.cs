using Azure.Storage.Blobs.Models;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.Blobs;

/// <summary>Reads containers and blobs with the Storage Blob Data Reader role.</summary>
internal sealed class BlobBrowser(DataPlaneClients clients, ListCache cache)
{
    public const int PreviewBytes = 64 * 1024;
    private const int PageSize = 500;

    public Task<IReadOnlyList<string>> GetContainersAsync(string account, bool refresh, CancellationToken cancellationToken) =>
        cache.GetAsync<IReadOnlyList<string>>(
            $"containers:{account}",
            async ct => await clients.Blobs(account).GetBlobContainersAsync(cancellationToken: ct).Select(c => c.Name).ToListAsync(ct),
            refresh,
            cancellationToken);

    public async Task<BlobListing> ListAsync(string account, string container, string? prefix, string? continuation, CancellationToken cancellationToken)
    {
        var client = clients.Blobs(account).GetBlobContainerClient(container);
        var pages = client.GetBlobsByHierarchyAsync(new GetBlobsByHierarchyOptions { Delimiter = "/", Prefix = prefix }, cancellationToken)
            .AsPages(continuation, PageSize);

        var page = await pages.FirstOrDefaultAsync(cancellationToken);
        if (page is null)
        {
            return new BlobListing(prefix ?? string.Empty, [], [], null);
        }

        var folders = page.Values.Where(i => i.IsPrefix).Select(i => i.Prefix).ToList();
        var blobs = page.Values.Where(i => i.IsBlob).Select(i => ToView(i.Blob)).ToList();
        return new BlobListing(prefix ?? string.Empty, folders, blobs, page.ContinuationToken);
    }

    public async Task<BlobPreview> PreviewAsync(string account, string container, string name, CancellationToken cancellationToken)
    {
        var blob = clients.Blobs(account).GetBlobContainerClient(container).GetBlobClient(name);
        var properties = (await blob.GetPropertiesAsync(cancellationToken: cancellationToken)).Value;
        var length = (int)Math.Min(properties.ContentLength, PreviewBytes);

        string? text = null;
        if (length > 0)
        {
            var download = await blob.DownloadContentAsync(new BlobDownloadOptions { Range = new Azure.HttpRange(0, length) }, cancellationToken);
            text = TextSniffer.TryDecode(download.Value.Content.ToMemory().Span, properties.ContentLength > length);
        }

        return new BlobPreview(name, properties.ContentLength, properties.ContentType, text, properties.ContentLength > length, properties.Metadata.AsReadOnly());
    }

    public async Task<(Stream Content, string ContentType)> OpenAsync(string account, string container, string name, CancellationToken cancellationToken)
    {
        var blob = clients.Blobs(account).GetBlobContainerClient(container).GetBlobClient(name);
        var download = await blob.DownloadStreamingAsync(cancellationToken: cancellationToken);
        return (download.Value.Content, download.Value.Details.ContentType ?? "application/octet-stream");
    }

    private static BlobItemView ToView(BlobItem item) =>
        new(item.Name, item.Properties.ContentLength, item.Properties.LastModified, item.Properties.ContentType, item.Properties.AccessTier?.ToString());
}
