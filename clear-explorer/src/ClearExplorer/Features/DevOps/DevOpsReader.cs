using Azure.Core;
using ClearExplorer.Platform;

namespace ClearExplorer.Features.DevOps;

/// <summary>Projects, repositories, pipelines, runs and environments of one Azure DevOps organization.</summary>
internal sealed class DevOpsReader(DevOpsClient client, ActivityLogReader activityLog, ListCache cache, TimeProvider clock)
{
    private const string Api = "api-version=7.1";
    private const string PreviewApi = "api-version=7.1-preview.1";
    private const int RunsShown = 30;
    private const int DeploymentsRead = 5;
    private const int DeploymentDays = 30;
    private const int FlowRuns = 12;
    private const int DeploymentsShown = 10;

    public Task<IReadOnlyList<DevOpsProject>> ProjectsAsync(string organization, bool refresh, CancellationToken cancellationToken) =>
        cache.GetAsync($"devops:{organization}:projects", async ct =>
        {
            using var json = await client.GetAsync(organization, $"_apis/projects?$top=500&{Api}", ct);
            return DevOpsJson.Projects(json.RootElement, organization);
        }, refresh, cancellationToken);

    public Task<IReadOnlyList<DevOpsRepository>> RepositoriesAsync(string organization, Guid project, bool refresh, CancellationToken cancellationToken) =>
        cache.GetAsync($"devops:{organization}:{project}:repos", async ct =>
        {
            using var json = await client.GetAsync(organization, $"{project}/_apis/git/repositories?{Api}", ct);
            return DevOpsJson.Repositories(json.RootElement);
        }, refresh, cancellationToken);

    public Task<IReadOnlyList<PipelineSummary>> PipelinesAsync(string organization, Guid project, bool refresh, CancellationToken cancellationToken) =>
        cache.GetAsync($"devops:{organization}:{project}:pipelines", async ct =>
        {
            using var json = await client.GetAsync(organization, $"{project}/_apis/build/definitions?includeLatestBuilds=true&{Api}", ct);
            return DevOpsJson.Pipelines(json.RootElement);
        }, refresh, cancellationToken);

    // Runs and stages change by the minute: read live, never cached.
    public async Task<IReadOnlyList<PipelineRun>> RunsAsync(string organization, Guid project, int pipelineId, CancellationToken cancellationToken)
    {
        using var json = await client.GetAsync(organization, $"{project}/_apis/build/builds?definitions={pipelineId}&$top={RunsShown}&queryOrder=queueTimeDescending&{Api}", cancellationToken);
        return DevOpsJson.Runs(json.RootElement);
    }

    /// <summary>The release flow of a pipeline over its last runs: see <see cref="PipelineFlow"/>.</summary>
    public async Task<PipelineFlow> FlowAsync(string organization, Guid project, int pipelineId, CancellationToken cancellationToken)
    {
        var listed = (await RunsAsync(organization, project, pipelineId, cancellationToken)).Take(FlowRuns).ToList();
        var stagesTask = Task.WhenAll(listed.Select(r => StagesAsync(organization, project, r.Id, cancellationToken)));
        var messagesTask = Task.WhenAll(listed.Select(async r => r.Message ?? await CommitMessageAsync(organization, project, r.Id, cancellationToken)));
        var stages = await stagesTask;
        var messages = await messagesTask;
        var runs = listed.Select((r, i) => r with { Message = messages[i] }).ToList();
        var flow = runs.Select((r, i) => new FlowRun(r, stages[i]
            .Where(st => st.Result is not null || !string.Equals(st.State, "pending", StringComparison.Ordinal))
            .GroupBy(st => st.Name, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Last().Result ?? g.Last().State, StringComparer.Ordinal))).ToList();
        var order = stages.FirstOrDefault(s => s.Count > 0)?.Select(st => st.Name).Distinct(StringComparer.Ordinal).ToList() ?? [];
        var current = order.Select((stage, index) => Current(flow, order, stage, index)).ToList();
        return new PipelineFlow(order, flow, current);
    }

    // The first line of the newest commit a run built; manual runs carry no message of their own.
    private async Task<string?> CommitMessageAsync(string organization, Guid project, int runId, CancellationToken cancellationToken)
    {
        using var json = await client.GetAsync(organization, $"{project}/_apis/build/builds/{runId}/changes?$top=1&{Api}", cancellationToken);
        var change = DevOpsJson.Values(json.RootElement).FirstOrDefault();
        return change.ValueKind == System.Text.Json.JsonValueKind.Object && change.TryGetProperty("message", out var m)
            ? m.GetString()?.Split('\n', 2)[0].Trim()
            : null;
    }

    // The newest run that passed the stage; "behind" counts newer runs that passed the stage before it but not this one.
    private static FlowStage Current(List<FlowRun> flow, List<string> order, string stage, int index)
    {
        var passed = flow.FindIndex(r => Passed(r, stage));
        if (passed < 0)
        {
            return new FlowStage(stage, null, 0);
        }

        var behind = index == 0 ? 0 : flow.Take(passed).Count(r => Passed(r, order[index - 1]));
        return new FlowStage(stage, flow[passed].Run, behind);
    }

    private static bool Passed(FlowRun run, string stage) =>
        run.Results.TryGetValue(stage, out var result) && result is "succeeded" or "succeededWithIssues";

    public async Task<IReadOnlyList<RunStage>> StagesAsync(string organization, Guid project, int runId, CancellationToken cancellationToken)
    {
        using var json = await client.GetAsync(organization, $"{project}/_apis/build/builds/{runId}/timeline?{Api}", cancellationToken);
        return DevOpsJson.Stages(json.RootElement);
    }

    /// <summary>
    /// What a run changed in Azure: activity log writes and deletes by the identities of the project's service
    /// connections while the run was going. Another run of the same connection at the same time shows up too.
    /// </summary>
    public async Task<IReadOnlyList<ResourceChange>> ChangesAsync(string organization, Guid project, int runId, CancellationToken cancellationToken)
    {
        PipelineRun run;
        using (var json = await client.GetAsync(organization, $"{project}/_apis/build/builds/{runId}?{Api}", cancellationToken))
        {
            run = DevOpsJson.Run(json.RootElement);
        }

        var connections = await ConnectionsAsync(organization, project, cancellationToken);
        if (run.Started is not { } started || connections.Count == 0)
        {
            return [];
        }

        var from = started - TimeSpan.FromMinutes(1);
        var to = (run.Finished ?? clock.GetUtcNow()) + TimeSpan.FromMinutes(2);
        var byApp = connections.GroupBy(c => c.AppId, StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => g.First().Name, StringComparer.OrdinalIgnoreCase);
        var subscriptions = connections.Select(c => Guid.TryParse(c.SubscriptionId, out var id) ? id : Guid.Empty).Where(id => id != Guid.Empty).Distinct();
        var perSubscription = await Task.WhenAll(subscriptions.Select(s => activityLog.ChangesAsync(s, from, to, byApp, cancellationToken)));
        return [.. perSubscription.SelectMany(c => c)];
    }

    /// <summary>
    /// Who deployed a resource: its recent changes by app identities, each matched to the service connection of a
    /// remembered organization and to the run of that project that was going at that moment.
    /// </summary>
    public async Task<IReadOnlyList<ResourceDeployment>> DeploymentsAsync(ResourceIdentifier resource, IReadOnlyList<string> organizations, CancellationToken cancellationToken)
    {
        var changes = await activityLog.AppChangesAsync(resource, clock.GetUtcNow(), DeploymentDays, cancellationToken);
        var deploys = changes.GroupBy(c => (c.AppId, Window: c.Time.ToUnixTimeSeconds() / 600)).Select(g => g.First()).Take(DeploymentsRead * 6).ToList();
        if (deploys.Count == 0)
        {
            return [];
        }

        var owners = await ConnectionOwnersAsync(organizations, cancellationToken);
        var result = new List<ResourceDeployment>();
        var found = new List<(Guid Project, string Pipeline, PipelineRun Run)>();
        foreach (var (appId, operation, time) in deploys)
        {
            if (!owners.TryGetValue(appId, out var owner))
            {
                result.Add(new ResourceDeployment(time, operation, appId, null, null, null, null, null, null, null, null, null));
                continue;
            }

            var run = found.FirstOrDefault(r => r.Project == owner.Project.Id && Covers(r.Run, time)) is { Pipeline: not null } known
                ? (known.Pipeline, known.Run) : await RunAtAsync(owner.Organization, owner.Project.Id, time, cancellationToken);
            if (run is { } match)
            {
                found.Add((owner.Project.Id, match.Pipeline, match.Run));
            }

            result.Add(new ResourceDeployment(time, operation, appId, owner.Organization, owner.Project.Name, owner.Connection,
                run?.Pipeline, run?.Run.Id, run?.Run.Number, run?.Run.Branch, run?.Run.Commit, run?.Run.Web));
        }

        // One line per run: a run that changes the resource several times shows its latest change.
        return [.. result.GroupBy(d => d.RunId is { } id ? $"{d.Organization}/{id}" : $"{d.AppId}/{d.Time:O}", StringComparer.Ordinal)
            .Select(g => g.First()).Take(DeploymentsShown)];
    }

    // Service connections of every project the user can see in the remembered organizations, by application id.
    private async Task<Dictionary<string, (string Organization, DevOpsProject Project, string Connection)>> ConnectionOwnersAsync(
        IReadOnlyList<string> organizations, CancellationToken cancellationToken)
    {
        var owners = new Dictionary<string, (string, DevOpsProject, string)>(StringComparer.OrdinalIgnoreCase);
        foreach (var organization in organizations.Where(DevOpsNames.IsOrganization))
        {
            IReadOnlyList<DevOpsProject> projects;
            try
            {
                projects = await ProjectsAsync(organization, refresh: false, cancellationToken);
            }
            catch (Azure.RequestFailedException)
            {
                continue;
            }

            foreach (var project in projects)
            {
                try
                {
                    foreach (var connection in await ConnectionsAsync(organization, project.Id, cancellationToken))
                    {
                        owners.TryAdd(connection.AppId, (organization, project, connection.Name));
                    }
                }
                catch (Azure.RequestFailedException)
                {
                    // No right to see this project's service connections: its deployments stay unnamed.
                }
            }
        }

        return owners;
    }

    // The run of the project that was going at the time of the change (started before it, finished after it).
    private async Task<(string Pipeline, PipelineRun Run)?> RunAtAsync(string organization, Guid project, DateTimeOffset time, CancellationToken cancellationToken)
    {
        var min = Uri.EscapeDataString((time - _lateEvents).UtcDateTime.ToString("O", System.Globalization.CultureInfo.InvariantCulture));
        var max = Uri.EscapeDataString(time.AddHours(6).UtcDateTime.ToString("O", System.Globalization.CultureInfo.InvariantCulture));
        using var json = await client.GetAsync(organization, $"{project}/_apis/build/builds?minTime={min}&maxTime={max}&queryOrder=finishTimeAscending&$top=50&{Api}", cancellationToken);
        if (!json.RootElement.TryGetProperty("value", out var builds))
        {
            return null;
        }

        foreach (var build in builds.EnumerateArray())
        {
            var run = DevOpsJson.Run(build);
            if (Covers(run, time))
            {
                var pipeline = build.TryGetProperty("definition", out var d) && d.TryGetProperty("name", out var n) ? n.GetString() ?? string.Empty : string.Empty;
                return (pipeline, run);
            }
        }

        return null;
    }

    // Activity log entries can land some minutes after the step that caused them has finished.
    private static readonly TimeSpan _lateEvents = TimeSpan.FromMinutes(15);

    private static bool Covers(PipelineRun run, DateTimeOffset time) =>
        run.Started <= time && (run.Finished is not { } finished || finished + _lateEvents >= time);

    private Task<IReadOnlyList<ServiceConnection>> ConnectionsAsync(string organization, Guid project, CancellationToken cancellationToken) =>
        cache.GetAsync($"devops:{organization}:{project}:connections", async ct =>
        {
            using var json = await client.GetAsync(organization, $"{project}/_apis/serviceendpoint/endpoints?type=azurerm&{Api}", ct);
            return DevOpsJson.AzureConnections(json.RootElement);
        }, refresh: false, cancellationToken);

    /// <summary>Every environment with its last deployment and the branch and commit of the run that made it.</summary>
    public async Task<IReadOnlyList<EnvironmentState>> EnvironmentsAsync(string organization, Guid project, CancellationToken cancellationToken)
    {
        IReadOnlyList<(int Id, string Name)> environments;
        using (var json = await client.GetAsync(organization, $"{project}/_apis/distributedtask/environments?$top=200&{PreviewApi}", cancellationToken))
        {
            environments = DevOpsJson.Environments(json.RootElement);
        }

        var last = await Task.WhenAll(environments.Select(async e =>
        {
            using var json = await client.GetAsync(organization, $"{project}/_apis/distributedtask/environments/{e.Id}/environmentdeploymentrecords?top={DeploymentsRead}&{PreviewApi}", cancellationToken);
            return DevOpsJson.LastDeployment(json.RootElement);
        }));

        var runs = await RunsByIdAsync(organization, project, [.. last.Where(d => d is not null).Select(d => d!.Value.RunId).Distinct()], cancellationToken);
        return
        [
            .. environments.Select((e, i) => new EnvironmentState(e.Id, e.Name, last[i] is { } d
                ? new EnvironmentDeployment(d.Pipeline, d.PipelineId, d.RunId, d.Stage, d.Result, d.Finished,
                    runs.GetValueOrDefault(d.RunId)?.Branch, runs.GetValueOrDefault(d.RunId)?.Commit, runs.GetValueOrDefault(d.RunId)?.Web)
                : null)),
        ];
    }

    private async Task<Dictionary<int, PipelineRun>> RunsByIdAsync(string organization, Guid project, IReadOnlyList<int> ids, CancellationToken cancellationToken)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        using var json = await client.GetAsync(organization, $"{project}/_apis/build/builds?buildIds={string.Join(',', ids)}&{Api}", cancellationToken);
        return DevOpsJson.Runs(json.RootElement).ToDictionary(r => r.Id);
    }
}
