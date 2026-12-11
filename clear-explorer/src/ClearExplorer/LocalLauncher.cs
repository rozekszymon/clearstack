using System.Diagnostics;
using ClearExplorer.Configuration;

namespace ClearExplorer;

/// <summary>Prints the local link with the session token and opens it in the default browser.</summary>
internal static class LocalLauncher
{
    public static void Announce(string url, ClearExplorerOptions options)
    {
        Console.WriteLine();
        Console.WriteLine("  ClearExplorer is running (Entra ID, RBAC only).");
        Console.WriteLine($"  Open: {url}");
        Console.WriteLine(options.ReadOnly ? "  Mode: read-only" : "  Mode: purge and resubmit need a typed confirmation");
        Console.WriteLine("  Press Ctrl+C to stop.");

        if (!options.NoBrowser)
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true })?.Dispose();
        }
    }
}
