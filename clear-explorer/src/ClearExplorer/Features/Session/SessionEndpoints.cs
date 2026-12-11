using System.Diagnostics;
using Azure.Identity;
using ClearExplorer.Configuration;
using ClearExplorer.Platform;
using Microsoft.Extensions.Options;

namespace ClearExplorer.Features.Session;

internal static class SessionEndpoints
{
    public static IEndpointRouteBuilder MapSession(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/session", GetSessionAsync);
        app.MapGet("/api/session/token", (AccessRefresher refresher, CancellationToken ct) => refresher.StatusAsync(ct));
        app.MapPost("/api/session/refresh", RefreshAsync);
        app.MapPost("/api/open", OpenLink);
        return app;
    }

    // The desktop window shows only ClearExplorer; documentation and portal links go to the default browser.
    private static IResult OpenLink(string url, IOptions<ClearExplorerOptions> options)
    {
        if (!options.Value.Desktop || !ExternalLinks.IsAllowed(url))
        {
            return Results.Problem("Only Azure portal and Microsoft Learn links open from here.", statusCode: StatusCodes.Status400BadRequest);
        }

        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true })?.Dispose();
        return Results.NoContent();
    }

    private static async Task<IResult> RefreshAsync(bool? newToken, AccessRefresher refresher, CancellationToken cancellationToken)
    {
        try
        {
            var status = await refresher.RefreshAsync(newToken ?? false, cancellationToken);
            return status is null
                ? Results.Problem("The browser signed in another account. ClearExplorer kept the account it was using.", statusCode: StatusCodes.Status409Conflict)
                : Results.Ok(status);
        }
        catch (AuthenticationFailedException)
        {
            return Results.Problem("The sign-in in the browser was not completed. Nothing changed.", statusCode: StatusCodes.Status400BadRequest);
        }
    }

    private static async Task<IResult> GetSessionAsync(SignedInUser user, IOptions<ClearExplorerOptions> options, CancellationToken cancellationToken)
    {
        var identity = await user.GetAsync(cancellationToken);
        return Results.Ok(new SessionInfo(identity.Name, options.Value.ReadOnly, options.Value.Desktop));
    }
}
