namespace ClearExplorer.Features.ServiceBus;

/// <summary>A message body ready to show: pretty JSON, plain text, or Base64 for binary content.</summary>
internal sealed record MessageBody(string Kind, string Text);
