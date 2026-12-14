using System.Net;
using System.Text;
using Azure;
using ClearExplorer.Features.DevOps;

namespace ClearExplorer.Tests.Features.DevOps;

public sealed class DevOpsClientTests
{
    [Theory]
    [InlineData(HttpStatusCode.Found)]
    [InlineData(HttpStatusCode.NonAuthoritativeInformation)]
    public void Check_SignInAnswer_MeansEntraNotAccepted(HttpStatusCode status)
    {
        using var response = new HttpResponseMessage(status);

        var error = Assert.Throws<RequestFailedException>(() => DevOpsClient.Check(response));

        Assert.Equal(DevOpsClient.EntraNotAccepted, error.ErrorCode);
        Assert.Equal(401, error.Status);
    }

    [Fact]
    public void Check_HtmlPageWith200_MeansEntraNotAccepted()
    {
        using var response = new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("<html>Sign in</html>", Encoding.UTF8, "text/html") };

        Assert.Equal(DevOpsClient.EntraNotAccepted, Assert.Throws<RequestFailedException>(() => DevOpsClient.Check(response)).ErrorCode);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.Forbidden)]
    public void Check_Denied_MeansNoAccess(HttpStatusCode status)
    {
        using var response = new HttpResponseMessage(status);

        var error = Assert.Throws<RequestFailedException>(() => DevOpsClient.Check(response));

        Assert.Equal(DevOpsClient.NoAccess, error.ErrorCode);
        Assert.Equal(403, error.Status);
    }

    [Fact]
    public void Check_Json200_Passes()
    {
        using var response = new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{}", Encoding.UTF8, "application/json") };

        DevOpsClient.Check(response);
    }
}
