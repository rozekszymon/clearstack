using Azure.Core;
using Azure.ResourceManager.ServiceBus;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.ServiceBus;

internal static class ServiceBusEndpoints
{
    public static IEndpointRouteBuilder MapServiceBus(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/servicebus/entities", GetEntitiesAsync);

        var group = app.MapGroup("/api/servicebus/{ns}");
        group.MapGet("/messages", PeekAsync);
        group.MapPost("/purge", PurgeAsync).AddEndpointFilter<ReadOnlyFilter>();
        group.MapPost("/resubmit", ResubmitAsync).AddEndpointFilter<ReadOnlyFilter>();
        return app;
    }

    private static async Task<IResult> GetEntitiesAsync(string namespaceId, bool? refresh, ServiceBusCatalog catalog, CancellationToken cancellationToken)
    {
        if (!ResourceIdentifier.TryParse(namespaceId, out var id) || id is null || id.ResourceType != ServiceBusNamespaceResource.ResourceType)
        {
            return Results.Problem("Not a Service Bus namespace resource id.", statusCode: StatusCodes.Status400BadRequest);
        }

        return Results.Ok(await catalog.GetEntitiesAsync(id, refresh ?? false, cancellationToken));
    }

    private static async Task<IResult> PeekAsync(
        string ns, string entity, bool? deadLetter, int? max, long? from, ServiceBusMessages messages, CancellationToken cancellationToken)
    {
        if (!AzureNames.IsServiceBusNamespace(ns))
        {
            return ApiProblems.InvalidServiceBusNamespace();
        }

        return ServiceBusEntityPath.TryParse(entity, out var path)
            ? Results.Ok(await messages.PeekAsync(ns, path, deadLetter ?? false, max ?? 50, from, cancellationToken))
            : InvalidEntity();
    }

    private static async Task<IResult> PurgeAsync(string ns, BulkRequest request, ServiceBusMessages messages, CancellationToken cancellationToken)
    {
        if (Validate(ns, request, out var path) is { } problem)
        {
            return problem;
        }

        return Results.Ok(await messages.PurgeAsync(ns, path, request.DeadLetter, cancellationToken));
    }

    private static async Task<IResult> ResubmitAsync(string ns, BulkRequest request, ServiceBusMessages messages, CancellationToken cancellationToken)
    {
        if (Validate(ns, request, out var path) is { } problem)
        {
            return problem;
        }

        if (!request.DeadLetter)
        {
            return Results.Problem("Only dead-lettered messages can be resubmitted.", statusCode: StatusCodes.Status400BadRequest);
        }

        return Results.Ok(await messages.ResubmitAsync(ns, path, request.SequenceNumbers, cancellationToken));
    }

    /// <summary>Checks the names and that the confirmation repeats the entity, so a stray call cannot empty a queue.</summary>
    internal static IResult? Validate(string ns, BulkRequest request, out ServiceBusEntityPath path)
    {
        path = new ServiceBusEntityPath(string.Empty, null);
        if (!AzureNames.IsServiceBusNamespace(ns))
        {
            return ApiProblems.InvalidServiceBusNamespace();
        }

        if (!ServiceBusEntityPath.TryParse(request.Entity, out path))
        {
            return InvalidEntity();
        }

        return string.Equals(request.Confirm, path.ToString(), StringComparison.Ordinal)
            ? null
            : Results.Problem("Type the entity path to confirm.", statusCode: StatusCodes.Status400BadRequest);
    }

    private static IResult InvalidEntity() =>
        Results.Problem("Entity must be 'queue' or 'topic/subscriptions/subscription'.", statusCode: StatusCodes.Status400BadRequest);
}
