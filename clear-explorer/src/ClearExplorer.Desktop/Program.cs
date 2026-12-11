using ClearExplorer;
using Photino.NET;

namespace ClearExplorer.Desktop;

/// <summary>
/// ClearExplorer in its own window: the same local server, bound to 127.0.0.1 on a free port, shown in the
/// system web view (WebView2 on Windows, WebKit on macOS). Closing the window stops the server.
/// </summary>
internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        var app = AppHost.Build([.. args, "--port", "0"], desktop: true);
        app.StartAsync().GetAwaiter().GetResult();
        try
        {
            new PhotinoWindow()
                .SetTitle("ClearExplorer")
                .SetUseOsDefaultSize(false)
                .SetSize(1440, 900)
                .SetMinSize(960, 600)
                .Center()
                .SetIconFile(Path.Combine(AppContext.BaseDirectory, "assets", "clear-explorer.png"))
                .SetTemporaryFilesPath(DataPath())
                .SetContextMenuEnabled(false)
                .Load(new Uri(AppHost.LocalUrl(app)))
                .WaitForClose();
        }
        finally
        {
            app.StopAsync().GetAwaiter().GetResult();
            app.DisposeAsync().AsTask().GetAwaiter().GetResult();
        }
    }

    // Web view data (cache, cookies) lives with the user's app data, not next to the executable.
    private static string DataPath()
    {
        var path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClearExplorer");
        Directory.CreateDirectory(path);
        return path;
    }
}
