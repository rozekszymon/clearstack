namespace ClearExplorer.Features.ServiceBus;

/// <summary>A queue, topic or subscription in the namespace tree, with its message counts.</summary>
internal sealed record ServiceBusEntityView(
    string Name,
    string Kind,
    string Path,
    EntityCounts? Counts,
    bool RequiresSession,
    IReadOnlyList<ServiceBusEntityView> Children);
