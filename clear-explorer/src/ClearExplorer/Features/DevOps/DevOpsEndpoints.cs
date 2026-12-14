using ClearExplorer.Platform;

namespace ClearExplorer.Features.DevOps;

internal static class DevOpsEndpoints
{
    public static IEndpointRouteBuilder MapDevOps(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/deployments", DeploymentsAsync);
        var group = app.MapGroup("/api/devops/{organization}").AddEndpointFilter(async (context, next) =>
            DevOpsNames.IsOrganization(context.HttpContext.GetRouteValue("organization") as string)
                ? await next(context)
                : Results.Problem("Not a valid Azure DevOps organization name.", statusCode: StatusCodes.Status400BadRequest));

        group.MapGet("/projects", (string organization, bool? refresh, DevOpsReader reader, CancellationToken ct) =>
            reader.ProjectsAsync(organization, refresh ?? false, ct));
        group.MapGet("/{project:guid}/repositories", (string organization, Guid project, bool? refresh, DevOpsReader reader, CancellationToken ct) =>
            reader.RepositoriesAsync(organization, project, refresh ?? false, ct));
        group.MapGet("/{project:guid}/pipelines", (string organization, Guid project, bool? refresh, DevOpsReader reader, CancellationToken ct) =>
            reader.PipelinesAsync(organization, project, refresh ?? false, ct));
        group.MapGet("/{project:guid}/pipelines/{pipelineId:int:min(1)}/runs", (string organization, Guid project, int pipelineId, DevOpsReader reader, CancellationToken ct) =>
            reader.RunsAsync(organization, project, pipelineId, ct));
        group.MapGet("/{project:guid}/pipelines/{pipelineId:int:min(1)}/flow", (string organization, Guid project, int pipelineId, DevOpsReader reader, CancellationToken ct) =>
            reader.FlowAsync(organization, project, pipelineId, ct));
        group.MapGet("/{project:guid}/runs/{runId:int:min(1)}/stages", (string organization, Guid project, int runId, DevOpsReader reader, CancellationToken ct) =>
            reader.StagesAsync(organization, project, runId, ct));
        group.MapGet("/{project:guid}/runs/{runId:int:min(1)}/changes", (string organization, Guid project, int runId, DevOpsReader reader, CancellationToken ct) =>
            reader.ChangesAsync(organization, project, runId, ct));
        group.MapGet("/{project:guid}/environments", (string organization, Guid project, DevOpsReader reader, CancellationToken ct) =>
            reader.EnvironmentsAsync(organization, project, ct));
        group.MapGet("/account", async (string organization, DevOpsAccounts accounts, CancellationToken ct) =>
            Results.Ok(new { account = await accounts.AccountOfAsync(organization, ct) }));
        group.MapPost("/signin", SignInAsync);
        group.MapPost("/signout", (string organization, DevOpsAccounts accounts, ListCache cache) =>
        {
            accounts.SignOut(organization);
            cache.Invalidate($"devops:{organization}:");
            return Results.NoContent();
        });
        return app;
    }

    private static async Task<IResult> DeploymentsAsync(string resourceId, DevOpsReader reader, Preferences.PreferencesStore preferences, CancellationToken cancellationToken)
    {
        if (!Azure.Core.ResourceIdentifier.TryParse(resourceId, out var resource) || resource?.SubscriptionId is null || resource.ResourceGroupName is null)
        {
            return Results.Problem("Not a valid Azure resource id.", statusCode: StatusCodes.Status400BadRequest);
        }

        var organizations = (await preferences.ReadAsync(cancellationToken)).DevOpsOrganizations ?? [];
        return Results.Ok(await reader.DeploymentsAsync(resource, organizations, cancellationToken));
    }

    private static async Task<IResult> SignInAsync(string organization, DevOpsAccounts accounts, ListCache cache, CancellationToken cancellationToken)
    {
        try
        {
            var account = await accounts.SignInAsync(organization, cancellationToken);
            cache.Invalidate($"devops:{organization}:");
            return Results.Ok(new { account });
        }
        catch (InvalidOperationException ex)
        {
            return Results.Problem(ex.Message, statusCode: StatusCodes.Status400BadRequest);
        }
        catch (Azure.Identity.AuthenticationFailedException)
        {
            return Results.Problem("The sign-in in the browser was not completed.", statusCode: StatusCodes.Status400BadRequest);
        }
    }
}
