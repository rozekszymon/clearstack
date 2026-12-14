namespace ClearExplorer.Platform;

/// <summary>Where the app keeps preferences and sign-in records; CLEAREXPLORER_HOME moves it, for example for tests.</summary>
internal static class AppFolder
{
    public static string Path =>
        Environment.GetEnvironmentVariable("CLEAREXPLORER_HOME") is { Length: > 0 } home
            ? home
            : System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".clear-explorer");
}
