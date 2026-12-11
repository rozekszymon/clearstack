using System.Text;
using System.Text.Json;

namespace ClearExplorer.Features.ServiceBus;

internal static class MessageBodyFormatter
{
    public const string Json = "json";
    public const string Text = "text";
    public const string Binary = "binary";

    private static readonly UTF8Encoding _strictUtf8 = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);
    private static readonly JsonSerializerOptions _indented = new() { WriteIndented = true };

    public static MessageBody Format(ReadOnlyMemory<byte> body)
    {
        string text;
        try
        {
            text = _strictUtf8.GetString(body.Span);
        }
        catch (DecoderFallbackException)
        {
            return new MessageBody(Binary, Convert.ToBase64String(body.Span));
        }

        return TryIndentJson(text, out var json) ? new MessageBody(Json, json) : new MessageBody(Text, text);
    }

    private static bool TryIndentJson(string text, out string json)
    {
        json = text;
        var trimmed = text.AsSpan().TrimStart();
        if (trimmed.IsEmpty || (trimmed[0] != '{' && trimmed[0] != '['))
        {
            return false;
        }

        try
        {
            using var document = JsonDocument.Parse(text);
            json = JsonSerializer.Serialize(document.RootElement, _indented);
            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }
}
