using ClearExplorer.Platform;

namespace ClearExplorer.Features.Queues;

internal static class QueuesEndpoints
{
    public static IEndpointRouteBuilder MapQueues(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/storage/{account}/queues");
        group.MapGet("/", GetQueuesAsync);
        group.MapGet("/{queue}/messages", PeekAsync);
        return app;
    }

    private static async Task<IResult> GetQueuesAsync(string account, bool? refresh, QueueBrowser browser, CancellationToken cancellationToken) =>
        AzureNames.IsStorageAccount(account)
            ? Results.Ok(await browser.GetQueuesAsync(account, refresh ?? false, cancellationToken))
            : ApiProblems.InvalidStorageAccount();

    private static async Task<IResult> PeekAsync(string account, string queue, QueueBrowser browser, CancellationToken cancellationToken) =>
        AzureNames.IsStorageAccount(account)
            ? Results.Ok(await browser.PeekAsync(account, queue, cancellationToken))
            : ApiProblems.InvalidStorageAccount();
}
