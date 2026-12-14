using System.Globalization;
using System.Text.Json;

namespace ClearExplorer.Features.DevOps;

/// <summary>Reads the Azure DevOps REST answers; only the fields ClearExplorer shows, anything missing is tolerated.</summary>
internal static class DevOpsJson
{
    public static IReadOnlyList<DevOpsProject> Projects(JsonElement root, string organization) =>
    [
        .. Values(root).Select(p => new DevOpsProject(
            p.GetProperty("id").GetGuid(),
            Text(p, "name") ?? string.Empty,
            Text(p, "description"),
            new Uri($"https://dev.azure.com/{organization}/{Uri.EscapeDataString(Text(p, "name") ?? string.Empty)}"))).OrderBy(p => p.Name, StringComparer.OrdinalIgnoreCase),
    ];

    public static IReadOnlyList<DevOpsRepository> Repositories(JsonElement root) =>
    [
        .. Values(root).Select(r => new DevOpsRepository(
            r.GetProperty("id").GetGuid(),
            Text(r, "name") ?? string.Empty,
            ShortBranch(Text(r, "defaultBranch")),
            r.TryGetProperty("size", out var size) && size.TryGetInt64(out var bytes) ? bytes : 0,
            r.TryGetProperty("isDisabled", out var disabled) && disabled.ValueKind == JsonValueKind.True,
            Link(Text(r, "webUrl")))).OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase),
    ];

    public static IReadOnlyList<PipelineSummary> Pipelines(JsonElement root) =>
    [
        .. Values(root).Select(d => new PipelineSummary(
            d.GetProperty("id").GetInt32(),
            Text(d, "name") ?? string.Empty,
            Text(d, "path") ?? "\\",
            d.TryGetProperty("latestBuild", out var latest) && latest.ValueKind == JsonValueKind.Object ? Run(latest) : null))
            .OrderBy(p => p.Folder, StringComparer.OrdinalIgnoreCase).ThenBy(p => p.Name, StringComparer.OrdinalIgnoreCase),
    ];

    public static IReadOnlyList<PipelineRun> Runs(JsonElement root) => [.. Values(root).Select(Run)];

    public static PipelineRun Run(JsonElement build) => new(
        build.GetProperty("id").GetInt32(),
        Text(build, "buildNumber") ?? string.Empty,
        Text(build, "status") ?? "unknown",
        Text(build, "result"),
        ShortBranch(Text(build, "sourceBranch")),
        Text(build, "sourceVersion"),
        build.TryGetProperty("requestedFor", out var who) ? Text(who, "displayName") : null,
        Time(build, "queueTime"),
        Time(build, "startTime"),
        Time(build, "finishTime"),
        build.TryGetProperty("_links", out var links) && links.TryGetProperty("web", out var web) ? Link(Text(web, "href")) : null,
        build.TryGetProperty("triggerInfo", out var trigger) ? FirstLine(Text(trigger, "ci.message")) : null,
        Text(build, "reason"));

    private static string? FirstLine(string? text) => text?.Split('\n', 2)[0].Trim() is { Length: > 0 } line ? line : null;

    /// <summary>The stages of a run's timeline, in their order.</summary>
    public static IReadOnlyList<RunStage> Stages(JsonElement root) =>
        root.TryGetProperty("records", out var records) && records.ValueKind == JsonValueKind.Array
            ?
            [
                .. records.EnumerateArray()
                    .Where(r => string.Equals(Text(r, "type"), "Stage", StringComparison.Ordinal))
                    .OrderBy(r => r.TryGetProperty("order", out var order) && order.TryGetInt32(out var n) ? n : int.MaxValue)
                    .Select(r => new RunStage(Text(r, "name") ?? Text(r, "identifier") ?? string.Empty, Text(r, "state") ?? "pending", Text(r, "result"), Time(r, "startTime"), Time(r, "finishTime"))),
            ]
            : [];

    public static IReadOnlyList<(int Id, string Name)> Environments(JsonElement root) =>
        [.. Values(root).Select(e => (e.GetProperty("id").GetInt32(), Text(e, "name") ?? string.Empty)).OrderBy(e => e.Item2, StringComparer.OrdinalIgnoreCase)];

    /// <summary>The newest deployment record of an environment: its pipeline, run (owner) and stage.</summary>
    public static (string Pipeline, int PipelineId, int RunId, string? Stage, string? Result, DateTimeOffset? Finished)? LastDeployment(JsonElement root)
    {
        var records = Values(root).Where(r => r.TryGetProperty("owner", out _)).ToArray();
        if (records.Length == 0)
        {
            return null;
        }

        var record = records.MaxBy(r => r.GetProperty("id").GetInt64());

        var definition = record.GetProperty("definition");
        return (Text(definition, "name") ?? string.Empty, definition.GetProperty("id").GetInt32(), record.GetProperty("owner").GetProperty("id").GetInt32(),
            Text(record, "stageName"), Text(record, "result"), Time(record, "finishTime"));
    }

    /// <summary>Azure Resource Manager connections with the application id of their identity.</summary>
    public static IReadOnlyList<ServiceConnection> AzureConnections(JsonElement root) =>
    [
        .. Values(root)
            .Where(e => string.Equals(Text(e, "type"), "azurerm", StringComparison.OrdinalIgnoreCase))
            .Select(e => new ServiceConnection(
                Text(e, "name") ?? string.Empty,
                e.TryGetProperty("authorization", out var auth) && auth.TryGetProperty("parameters", out var p) ? Text(p, "serviceprincipalid") ?? string.Empty : string.Empty,
                e.TryGetProperty("data", out var data) ? Text(data, "subscriptionId") : null))
            .Where(c => c.AppId.Length > 0),
    ];

    public static JsonElement[] Values(JsonElement root) =>
        root.TryGetProperty("value", out var value) && value.ValueKind == JsonValueKind.Array ? [.. value.EnumerateArray()] : [];

    private static string? Text(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static DateTimeOffset? Time(JsonElement element, string name) =>
        DateTimeOffset.TryParse(Text(element, name), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var time) ? time : null;

    private static Uri? Link(string? url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) && string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.Ordinal) ? uri : null;

    private static string? ShortBranch(string? reference) =>
        reference?.StartsWith("refs/heads/", StringComparison.Ordinal) == true ? reference["refs/heads/".Length..] : reference;
}
