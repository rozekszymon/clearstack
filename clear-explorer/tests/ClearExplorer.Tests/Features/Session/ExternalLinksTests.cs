using ClearExplorer.Features.Session;

namespace ClearExplorer.Tests.Features.Session;

public sealed class ExternalLinksTests
{
    [Theory]
    [InlineData("https://portal.azure.com/#view/Microsoft_Azure_PIMCommon/ActivationMenuBlade/~/azurerbac", true)]
    [InlineData("https://learn.microsoft.com/azure/role-based-access-control/troubleshooting", true)]
    [InlineData("https://dev.azure.com/demo-org/Shop/_build/results?buildId=12", true)]
    [InlineData("http://portal.azure.com/", false)]
    [InlineData("https://portal.azure.com.evil.example/", false)]
    [InlineData("https://user@portal.azure.com/", false)]
    [InlineData("https://portal.azure.com:8443/", false)]
    [InlineData("file:///C:/Windows/System32/calc.exe", false)]
    [InlineData("not a url", false)]
    [InlineData(null, false)]
    public void IsAllowed_OnlyHttpsMicrosoftHosts(string? link, bool expected) => Assert.Equal(expected, ExternalLinks.IsAllowed(link));
}
