using ClearExplorer.Features.LogAnalytics;
using ClearExplorer.Features.Preferences;

namespace ClearExplorer.Tests.Features.LogAnalytics;

public sealed class LogAnalyticsTests
{
    [Theory]
    [InlineData("activity", "AzureActivity")]
    [InlineData("exceptions", "AppExceptions")]
    [InlineData("traces", "AppTraces")]
    [InlineData("requests", "AppRequests")]
    public void QueryUsesSelectedTableAndCapsResults(string source, string table)
    {
        var query = WorkspaceReader.Query(source);
        Assert.StartsWith(table, query, StringComparison.Ordinal);
        Assert.Contains("top 200 by TimeGenerated desc", query, StringComparison.Ordinal);
    }

    [Fact]
    public void RejectsUnknownSource() => Assert.Null(WorkspaceReader.Query("unknown"));

    [Theory]
    [InlineData("exceptions", "OuterMessage")]
    [InlineData("traces", "Message")]
    [InlineData("requests", "Name")]
    public void AppMessagesRequireExplicitOptIn(string source, string column)
    {
        Assert.DoesNotContain("Message", WorkspaceReader.Query(source), StringComparison.Ordinal);
        Assert.Contains($"substring({column}, 0, 2048)", WorkspaceReader.Query(source, includeMessages: true), StringComparison.Ordinal);
    }

    [Fact]
    public void ActivityAlwaysReturnsOnlyOperationMetadata() =>
        Assert.Equal(WorkspaceReader.Query("activity"), WorkspaceReader.Query("activity", includeMessages: true));

    [Fact]
    public void UnlinkKeepsOtherPipelinesAndOriginalPreferences()
    {
        var id = Guid.NewGuid();
        var first = LogAnalyticsEndpoints.SetWorkspace(UserPreferences.Empty, "one", id);
        var second = LogAnalyticsEndpoints.SetWorkspace(first, "two", Guid.NewGuid());
        var result = LogAnalyticsEndpoints.SetWorkspace(second, "two", null);
        Assert.Equal(id, Assert.Single(result.PipelineWorkspaces!).Value);
        Assert.Equal(2, second.PipelineWorkspaces!.Count);
        Assert.Null(UserPreferences.Empty.PipelineWorkspaces);
    }
}
