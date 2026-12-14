using ClearExplorer.Features.DevOps;

namespace ClearExplorer.Tests.Features.DevOps;

public sealed class DevOpsNamesTests
{
    [Theory]
    [InlineData("demo-org", true)]
    [InlineData("a", true)]
    [InlineData("Contoso2", true)]
    [InlineData("-demo", false)]
    [InlineData("demo-", false)]
    [InlineData("demo.org", false)]
    [InlineData("demo/../other", false)]
    [InlineData("evil.example#", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void IsOrganization_OnlyPlainNames(string? name, bool expected) => Assert.Equal(expected, DevOpsNames.IsOrganization(name));

    [Fact]
    public void IsOrganization_LongerThan50_IsRejected() => Assert.False(DevOpsNames.IsOrganization(new string('a', 51)));
}
