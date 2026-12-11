using System.ComponentModel.DataAnnotations;

namespace ClearExplorer.Configuration;

/// <summary>Command-line settings of one ClearExplorer run.</summary>
internal sealed class ClearExplorerOptions
{
    public const string SectionName = "ClearExplorer";

    /// <summary>Local port; 0 picks a free one.</summary>
    [Range(0, 65535)]
    public int Port { get; init; }

    /// <summary>Entra tenant to sign in to; empty uses the default of the credential (for example az login).</summary>
    public string? Tenant { get; init; }

    /// <summary>Blocks every write (purge, resubmit, revealing secrets).</summary>
    public bool ReadOnly { get; init; }

    public bool NoBrowser { get; init; }

    /// <summary>Hosted by the desktop app: links to other sites open in the default browser, not in the app window.</summary>
    public bool Desktop { get; init; }

    /// <summary>Maps the command-line switches onto this section.</summary>
    public static IDictionary<string, string> SwitchMappings { get; } = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["--port"] = $"{SectionName}:{nameof(Port)}",
        ["--tenant"] = $"{SectionName}:{nameof(Tenant)}",
        ["--read-only"] = $"{SectionName}:{nameof(ReadOnly)}",
        ["--no-browser"] = $"{SectionName}:{nameof(NoBrowser)}",
    };
}
