using Azure.Core;
using Azure.ResourceManager.AppService;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.AppSettings;

internal static class AppSettingsEndpoints
{
    public static IEndpointRouteBuilder MapAppSettings(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/appsettings", GetAsync);
        app.MapGet("/api/appsettings/reveal", RevealAsync).AddEndpointFilter<ReadOnlyFilter>();
        return app;
    }

    private static async Task<IResult> GetAsync(string siteId, AppSettingsReader reader, CancellationToken cancellationToken) =>
        TryParseSite(siteId, out var id)
            ? Results.Ok(await reader.GetAsync(id, cancellationToken))
            : InvalidSite();

    private static async Task<IResult> RevealAsync(string siteId, string name, AppSettingsReader reader, CancellationToken cancellationToken)
    {
        if (!TryParseSite(siteId, out var id))
        {
            return InvalidSite();
        }

        var value = await reader.RevealAsync(id, name, cancellationToken);
        return value is null ? Results.NotFound() : Results.Ok(new { name, value });
    }

    private static bool TryParseSite(string value, out ResourceIdentifier id)
    {
        id = new ResourceIdentifier("/");
        if (!ResourceIdentifier.TryParse(value, out var parsed) || parsed is null || parsed.ResourceType != WebSiteResource.ResourceType)
        {
            return false;
        }

        id = parsed;
        return true;
    }

    private static IResult InvalidSite() =>
        Results.Problem("Not an App Service or Function App resource id.", statusCode: StatusCodes.Status400BadRequest);
}
