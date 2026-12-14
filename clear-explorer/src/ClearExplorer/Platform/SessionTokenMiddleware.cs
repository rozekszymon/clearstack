namespace ClearExplorer.Platform;

/// <summary>Rejects API calls without the session token, so other web pages cannot drive the local API.</summary>
internal sealed class SessionTokenMiddleware(RequestDelegate next, SessionToken token)
{
    public Task InvokeAsync(HttpContext context)
    {
        if (!context.Request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase))
        {
            return next(context);
        }

        context.Response.Headers.CacheControl = "no-store";
        if (token.Matches(context.Request.Headers[SessionToken.HeaderName]))
        {
            return next(context);
        }

        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return context.Response.WriteAsJsonAsync(new { title = "Open ClearExplorer from the link printed in the terminal." }, context.RequestAborted);
    }
}
