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

    private static readonly string[] _flags = ["--read-only", "--no-browser"];

    /// <summary>
    /// Gives a bare flag the value the command-line provider needs: on its own the provider drops a flag at the end of
    /// the line, and takes the next switch as the value of a flag before it.
    /// </summary>
    public static string[] ExpandFlags(IReadOnlyList<string> args)
    {
        var expanded = new List<string>(args.Count + _flags.Length);
        for (var i = 0; i < args.Count; i++)
        {
            expanded.Add(args[i]);
            var hasValue = i + 1 < args.Count && bool.TryParse(args[i + 1], out _);
            if (_flags.Contains(args[i], StringComparer.OrdinalIgnoreCase) && !hasValue)
            {
                expanded.Add(bool.TrueString);
            }
        }

        return [.. expanded];
    }
}
