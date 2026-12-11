using Azure;
using Azure.Identity;
using Azure.Messaging.ServiceBus;
using ClearExplorer.Platform;

namespace ClearExplorer.Tests.Platform;

public sealed class AzureExceptionHandlerTests
{
    [Fact]
    public void Describe_Forbidden_Returns403WithErrorCode()
    {
        var (status, title) = AzureExceptionHandler.Describe(new RequestFailedException(403, "secret details", "AuthorizationPermissionMismatch", null));

        Assert.Equal(403, status);
        Assert.Contains("AuthorizationPermissionMismatch", title, StringComparison.Ordinal);
        Assert.DoesNotContain("secret details", title, StringComparison.Ordinal);
    }

    [Fact]
    public void Describe_NotSignedIn_Returns401() =>
        Assert.Equal(401, AzureExceptionHandler.Describe(new CredentialUnavailableException("no az")).Status);

    [Fact]
    public void Describe_ServiceBusUnauthorized_Returns403() =>
        Assert.Equal(403, AzureExceptionHandler.Describe(new UnauthorizedAccessException("claim")).Status);

    [Fact]
    public void Describe_EntityMissing_Returns404() =>
        Assert.Equal(404, AzureExceptionHandler.Describe(new ServiceBusException("gone", ServiceBusFailureReason.MessagingEntityNotFound)).Status);

    [Fact]
    public void Describe_UnrelatedException_IsNotHandled() =>
        Assert.Null(AzureExceptionHandler.Describe(new InvalidOperationException("bug")).Status);
}
