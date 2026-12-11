using Azure.Core;

namespace ClearExplorer.Features.Access;

internal static class AccessEndpoints
{
    public static IEndpointRouteBuilder MapAccess(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/access", GetReportAsync);
        return app;
    }

    private static async Task<IResult> GetReportAsync(string resourceId, AccessService access, CancellationToken cancellationToken)
    {
        if (!TryParse(resourceId, out var id))
        {
            return Results.Problem("Not a resource id ClearExplorer can check.", statusCode: StatusCodes.Status400BadRequest);
        }

        return Results.Ok(await access.GetReportAsync(id, cancellationToken));
    }

    internal static bool TryParse(string? value, out ResourceIdentifier id)
    {
        id = null!;
        if (string.IsNullOrWhiteSpace(value) || !ResourceIdentifier.TryParse(value, out var parsed) || parsed is null)
        {
            return false;
        }

        id = parsed;
        return parsed.SubscriptionId is not null && AccessCatalog.For(parsed.ResourceType.ToString()).Count > 0;
    }
}
