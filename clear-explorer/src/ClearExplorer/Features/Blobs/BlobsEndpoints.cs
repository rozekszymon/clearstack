using ClearExplorer.Platform;

namespace ClearExplorer.Features.Blobs;

internal static class BlobsEndpoints
{
    public static IEndpointRouteBuilder MapBlobs(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/storage/{account}/containers");
        group.MapGet("/", GetContainersAsync);
        group.MapGet("/{container}/blobs", ListAsync);
        group.MapGet("/{container}/preview", PreviewAsync);
        group.MapGet("/{container}/download", DownloadAsync);
        return app;
    }

    private static async Task<IResult> GetContainersAsync(string account, bool? refresh, BlobBrowser browser, CancellationToken cancellationToken) =>
        AzureNames.IsStorageAccount(account)
            ? Results.Ok(await browser.GetContainersAsync(account, refresh ?? false, cancellationToken))
            : ApiProblems.InvalidStorageAccount();

    private static async Task<IResult> ListAsync(string account, string container, string? prefix, string? continuation, BlobBrowser browser, CancellationToken cancellationToken) =>
        AzureNames.IsStorageAccount(account)
            ? Results.Ok(await browser.ListAsync(account, container, prefix, continuation, cancellationToken))
            : ApiProblems.InvalidStorageAccount();

    private static async Task<IResult> PreviewAsync(string account, string container, string name, BlobBrowser browser, CancellationToken cancellationToken) =>
        AzureNames.IsStorageAccount(account)
            ? Results.Ok(await browser.PreviewAsync(account, container, name, cancellationToken))
            : ApiProblems.InvalidStorageAccount();

    private static async Task<IResult> DownloadAsync(string account, string container, string name, BlobBrowser browser, CancellationToken cancellationToken)
    {
        if (!AzureNames.IsStorageAccount(account))
        {
            return ApiProblems.InvalidStorageAccount();
        }

        var (content, contentType) = await browser.OpenAsync(account, container, name, cancellationToken);
        return Results.Stream(content, contentType, fileDownloadName: Path.GetFileName(name));
    }
}
