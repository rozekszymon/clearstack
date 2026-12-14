using ClearExplorer.Features.DevOps;
using ClearExplorer.Features.Preferences;

namespace ClearExplorer.Features.LogAnalytics;

internal static class LogAnalyticsEndpoints
{
    public static IEndpointRouteBuilder MapLogAnalytics(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/log-analytics");
        group.MapGet("/{subscription:guid}/workspaces", (Guid subscription, WorkspaceReader reader, CancellationToken ct) =>
            reader.ListAsync(subscription, ct));
        group.MapGet("/{workspace:guid}/events", EventsAsync);
        group.MapPut("/{subscription:guid}/{organization}/{project:guid}/{pipeline:int:min(1)}", LinkAsync);
        return app;
    }

    private static async Task<IResult> EventsAsync(Guid workspace, DateTimeOffset from, DateTimeOffset to, string source, bool? includeMessages,
        WorkspaceReader reader, CancellationToken cancellationToken)
    {
        var query = WorkspaceReader.Query(source, includeMessages is true);
        if (query is null || to <= from || to - from > TimeSpan.FromDays(7))
        {
            return Results.BadRequest(new { detail = "Choose a supported table and a window of up to seven days." });
        }

        return Results.Ok(await reader.EventsAsync(workspace, query, from, to, cancellationToken));
    }

    private static async Task<IResult> LinkAsync(Guid subscription, string organization, Guid project, int pipeline, Guid? workspace,
        PreferencesStore store, CancellationToken cancellationToken)
    {
        if (!DevOpsNames.IsOrganization(organization) || workspace == Guid.Empty)
        {
            return Results.BadRequest();
        }

        var key = string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{subscription}/{organization.ToLowerInvariant()}/{project}/{pipeline}");
        var prefs = await store.UpdateAsync(p => SetWorkspace(p, key, workspace), cancellationToken);
        return Results.Ok(prefs.PipelineWorkspaces);
    }

    internal static UserPreferences SetWorkspace(UserPreferences prefs, string key, Guid? workspace)
    {
        var links = new Dictionary<string, Guid>(prefs.PipelineWorkspaces ?? new Dictionary<string, Guid>(StringComparer.Ordinal), StringComparer.Ordinal);
        if (workspace.HasValue)
        {
            links[key] = workspace.Value;
        }
        else
        {
            links.Remove(key);
        }

        return prefs with { PipelineWorkspaces = links };
    }
}
