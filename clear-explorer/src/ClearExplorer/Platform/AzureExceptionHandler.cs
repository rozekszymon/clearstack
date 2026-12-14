using Azure;
using Azure.Identity;
using Azure.Messaging.ServiceBus;
using ClearExplorer.Features.DevOps;
using Microsoft.AspNetCore.Diagnostics;

namespace ClearExplorer.Platform;

/// <summary>Turns Azure SDK failures into Problem Details the UI can show, without leaking response bodies.</summary>
internal sealed partial class AzureExceptionHandler(IProblemDetailsService problems, ILogger<AzureExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(httpContext);
        var (status, title) = Describe(exception);
        if (status is null)
        {
            return false;
        }

        LogAzureFailure(logger, status.Value, title);
        httpContext.Response.StatusCode = status.Value;
        return await problems.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            Exception = exception,
            ProblemDetails = { Status = status, Title = title, Extensions = { ["code"] = Code(exception) } },
        });
    }

    internal static (int? Status, string Title) Describe(Exception exception) => exception switch
    {
        AuthenticationFailedException or CredentialUnavailableException =>
            (StatusCodes.Status401Unauthorized, "Not signed in to Azure. Run 'az login' (or sign in with Visual Studio) and retry."),
        RequestFailedException { ErrorCode: DevOpsClient.EntraNotAccepted } =>
            (StatusCodes.Status401Unauthorized, "This Azure DevOps organization does not accept the account you are signed in with. Sign in for this organization, or connect it to Microsoft Entra ID."),
        RequestFailedException { ErrorCode: DevOpsClient.NoAccess } =>
            (StatusCodes.Status403Forbidden, "Azure DevOps denied access. Your account is not a member of this organization or project."),
        RequestFailedException { Status: StatusCodes.Status403Forbidden } ex =>
            (StatusCodes.Status403Forbidden, $"Azure denied access ({ex.ErrorCode ?? "403"}). Your account lacks the RBAC role for this action."),
        RequestFailedException { Status: StatusCodes.Status404NotFound } ex =>
            (StatusCodes.Status404NotFound, $"Not found ({ex.ErrorCode ?? "404"})."),
        RequestFailedException ex =>
            (StatusCodes.Status502BadGateway, $"Azure returned {ex.Status} ({ex.ErrorCode ?? "no error code"})."),
        UnauthorizedAccessException =>
            (StatusCodes.Status403Forbidden, "Service Bus denied access. Your account lacks the Azure Service Bus Data role for this action."),
        ServiceBusException { Reason: ServiceBusFailureReason.MessagingEntityNotFound } =>
            (StatusCodes.Status404NotFound, "Service Bus entity not found."),
        ServiceBusException ex =>
            (StatusCodes.Status502BadGateway, $"Service Bus failed ({ex.Reason})."),
        _ => (null, string.Empty),
    };

    // The UI uses the code to tell a missing role (403) from other failures; it never carries response bodies.
    private static string? Code(Exception exception) => exception switch
    {
        RequestFailedException ex => ex.ErrorCode,
        UnauthorizedAccessException => "Unauthorized",
        _ => null,
    };

    [LoggerMessage(Level = LogLevel.Warning, Message = "Azure call failed with {Status}: {Title}")]
    private static partial void LogAzureFailure(ILogger logger, int status, string title);
}
