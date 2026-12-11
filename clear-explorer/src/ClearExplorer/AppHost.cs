using ClearExplorer.Configuration;
using ClearExplorer.Features.Access;
using ClearExplorer.Features.AppSettings;
using ClearExplorer.Features.Blobs;
using ClearExplorer.Features.Discovery;
using ClearExplorer.Features.Preferences;
using ClearExplorer.Features.Queues;
using ClearExplorer.Features.ServiceBus;
using ClearExplorer.Features.Session;
using ClearExplorer.Features.Tables;
using ClearExplorer.Platform;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;

namespace ClearExplorer;

/// <summary>Builds the local server; the terminal tool and the desktop app both host it.</summary>
internal static class AppHost
{
    public static WebApplication Build(string[] args, bool desktop = false)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            Args = args,
            ContentRootPath = AppContext.BaseDirectory,
            WebRootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot"),
        });
        builder.Configuration.AddCommandLine(args, ClearExplorerOptions.SwitchMappings);
        if (desktop)
        {
            builder.Configuration[$"{ClearExplorerOptions.SectionName}:{nameof(ClearExplorerOptions.Desktop)}"] = "true";
        }

        builder.Services.AddClearExplorer();

        var options = builder.Configuration.GetSection(ClearExplorerOptions.SectionName).Get<ClearExplorerOptions>() ?? new ClearExplorerOptions();
        builder.WebHost.UseUrls($"http://127.0.0.1:{options.Port}");

        var app = builder.Build();
        app.UseResponseCompression();
        app.UseExceptionHandler();
        app.UseMiddleware<SessionTokenMiddleware>();
        app.UseDefaultFiles();
        app.UseStaticFiles(new StaticFileOptions
        {
            // The UI ships with the tool: always revalidate so an upgrade never runs against a stale script.
            OnPrepareResponse = context => context.Context.Response.Headers.CacheControl = "no-cache",
        });

        app.MapSession()
            .MapDiscovery()
            .MapTables()
            .MapBlobs()
            .MapQueues()
            .MapServiceBus()
            .MapAppSettings()
            .MapPreferences()
            .MapAccess();
        return app;
    }

    /// <summary>The page to open once the server listens: its address with the session token.</summary>
    public static string LocalUrl(WebApplication app)
    {
        var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()?.Addresses.FirstOrDefault()
            ?? throw new InvalidOperationException("The server has no address.");
        return $"{address}/#t={app.Services.GetRequiredService<SessionToken>().Value}";
    }
}
