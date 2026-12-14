using System.Text.Json;
using ClearExplorer.Features.DevOps;

namespace ClearExplorer.Tests.Features.DevOps;

public sealed class DevOpsJsonTests
{
    // Trimmed samples in the shape dev.azure.com sends them.
    private const string Definitions = """
        {"count":2,"value":[
          {"id":7,"name":"deploy-shop","path":"\\infra","latestBuild":{"id":120,"buildNumber":"20261214.3","status":"completed","result":"succeeded",
            "sourceBranch":"refs/heads/main","sourceVersion":"4f2a9c1","requestedFor":{"displayName":"Demo User"},
            "queueTime":"2026-12-14T10:00:00Z","startTime":"2026-12-14T10:00:05Z","finishTime":"2026-12-14T10:04:00Z",
            "_links":{"web":{"href":"https://dev.azure.com/demo-org/Shop/_build/results?buildId=120"}}}},
          {"id":3,"name":"api-ci","path":"\\"}]}
        """;

    [Fact]
    public void Pipelines_ReadsLatestRunAndSortsByFolderThenName()
    {
        var pipelines = DevOpsJson.Pipelines(Parse(Definitions));

        Assert.Equal(["api-ci", "deploy-shop"], pipelines.Select(p => p.Name), StringComparer.Ordinal);
        Assert.Null(pipelines[0].Latest);
        var run = pipelines[1].Latest!;
        Assert.Equal((120, "main", "4f2a9c1", "succeeded", "Demo User"), (run.Id, run.Branch, run.Commit, run.Result, run.RequestedBy));
        Assert.Equal(new DateTimeOffset(2026, 12, 14, 10, 4, 0, TimeSpan.Zero), run.Finished);
        Assert.Equal("dev.azure.com", run.Web!.Host);
    }

    [Fact]
    public void Run_StillRunning_HasNoResultOrFinish()
    {
        var run = DevOpsJson.Run(Parse("""{"id":5,"buildNumber":"5","status":"inProgress","sourceBranch":"refs/pull/9/merge"}"""));

        Assert.Equal(("inProgress", null, null, "refs/pull/9/merge"), (run.Status, run.Result, run.Finished, run.Branch));
    }

    [Fact]
    public void Run_NonHttpsLink_IsDropped() =>
        Assert.Null(DevOpsJson.Run(Parse("""{"id":5,"_links":{"web":{"href":"javascript:alert(1)"}}}""")).Web);

    [Fact]
    public void Stages_OnlyStageRecordsInOrder()
    {
        var stages = DevOpsJson.Stages(Parse("""
            {"records":[
              {"type":"Job","name":"Deploy","order":1},
              {"type":"Stage","name":"prd","order":3,"state":"pending"},
              {"type":"Stage","name":"dev","order":1,"state":"completed","result":"succeeded","startTime":"2026-12-14T10:01:00Z"},
              {"type":"Stage","identifier":"tst","order":2,"state":"completed","result":"failed"}]}
            """));

        Assert.Equal(["dev", "tst", "prd"], stages.Select(s => s.Name), StringComparer.Ordinal);
        Assert.Equal(["succeeded", "failed", null], stages.Select(s => s.Result), StringComparer.Ordinal);
    }

    [Fact]
    public void LastDeployment_TakesNewestRecordWithOwner()
    {
        var last = DevOpsJson.LastDeployment(Parse("""
            {"value":[
              {"id":40,"stageName":"dev","result":"succeeded","definition":{"id":7,"name":"deploy-shop"},"owner":{"id":118}},
              {"id":44,"stageName":"prd","result":"failed","finishTime":"2026-12-14T11:00:00Z","definition":{"id":7,"name":"deploy-shop"},"owner":{"id":120}},
              {"id":45,"definition":{"id":7,"name":"deploy-shop"}}]}
            """));

        Assert.Equal(("deploy-shop", 7, 120, "prd", "failed"), (last!.Value.Pipeline, last.Value.PipelineId, last.Value.RunId, last.Value.Stage, last.Value.Result));
    }

    [Fact]
    public void LastDeployment_NoRecords_IsNull() => Assert.Null(DevOpsJson.LastDeployment(Parse("""{"count":0,"value":[]}""")));

    [Fact]
    public void Projects_LinkEscapesTheName()
    {
        var project = Assert.Single(DevOpsJson.Projects(Parse("""{"value":[{"id":"0f6b0c8e-2c1e-4a8e-9a55-2b0c1b2d3e4f","name":"Web Shop"}]}"""), "demo-org"));

        Assert.Equal("https://dev.azure.com/demo-org/Web%20Shop", project.Web.AbsoluteUri);
    }

    [Fact]
    public void Repositories_ReadsDefaultBranchSizeAndDisabled()
    {
        var repo = Assert.Single(DevOpsJson.Repositories(Parse("""
            {"value":[{"id":"0f6b0c8e-2c1e-4a8e-9a55-2b0c1b2d3e4f","name":"shop","defaultBranch":"refs/heads/main","size":2048,"isDisabled":true}]}
            """)));

        Assert.Equal(("main", 2048L, true), (repo.DefaultBranch, repo.Size, repo.Disabled));
    }

    private static JsonElement Parse(string json) => JsonElement.Parse(json);
}
