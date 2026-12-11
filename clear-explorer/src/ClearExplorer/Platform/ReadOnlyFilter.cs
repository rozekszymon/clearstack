using ClearExplorer.Configuration;
using Microsoft.Extensions.Options;

namespace ClearExplorer.Platform;

/// <summary>Endpoint filter for every operation that changes data or reveals a secret.</summary>
internal sealed class ReadOnlyFilter(IOptions<ClearExplorerOptions> options) : IEndpointFilter
{
    public ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        ArgumentNullException.ThrowIfNull(next);
        return options.Value.ReadOnly
            ? ValueTask.FromResult<object?>(Results.Problem("ClearExplorer runs with --read-only.", statusCode: StatusCodes.Status403Forbidden))
            : next(context);
    }
}
