namespace ClearExplorer.Features.ServiceBus;

/// <summary>
/// A purge or a resubmit. <see cref="Confirm"/> must repeat the entity path, as typed in the confirmation dialog.
/// <see cref="SequenceNumbers"/> limits a resubmit to the selected messages; empty means all of them.
/// </summary>
internal sealed record BulkRequest(string Entity, bool DeadLetter, string Confirm, IReadOnlyList<long>? SequenceNumbers);
