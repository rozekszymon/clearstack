namespace ClearExplorer.Features.ServiceBus;

/// <summary>A queue ("orders") or a topic subscription ("orders/subscriptions/billing").</summary>
internal sealed record ServiceBusEntityPath(string QueueOrTopic, string? Subscription)
{
    private const string SubscriptionsSegment = "subscriptions";

    /// <summary>Where a resubmitted message goes: the queue itself, or the topic (which fans out to every matching subscription).</summary>
    public string SendTarget => QueueOrTopic;

    public bool IsSubscription => Subscription is not null;

    public override string ToString() => Subscription is null ? QueueOrTopic : $"{QueueOrTopic}/{SubscriptionsSegment}/{Subscription}";

    public static bool TryParse(string? value, out ServiceBusEntityPath path)
    {
        path = new ServiceBusEntityPath(string.Empty, null);
        if (string.IsNullOrWhiteSpace(value))
        {
            return false;
        }

        var parts = value.Split('/');
        if (parts.Length == 1 && IsName(parts[0]))
        {
            path = new ServiceBusEntityPath(parts[0], null);
            return true;
        }

        if (parts.Length == 3 && IsName(parts[0]) && string.Equals(parts[1], SubscriptionsSegment, StringComparison.OrdinalIgnoreCase) && IsName(parts[2]))
        {
            path = new ServiceBusEntityPath(parts[0], parts[2]);
            return true;
        }

        return false;
    }

    private static bool IsName(string part) =>
        part.Length is > 0 and <= 260 && part.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.' or '~');
}
