using System.Text;

namespace ClearExplorer.Features.Queues;

/// <summary>Storage queue bodies are often Base64 (the Functions default): show the decoded text when it is valid UTF-8.</summary>
internal static class QueueBodyDecoder
{
    private static readonly UTF8Encoding _strictUtf8 = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);

    public static (string Body, bool WasBase64) Decode(string raw)
    {
        ArgumentNullException.ThrowIfNull(raw);
        var buffer = new byte[raw.Length];
        if (raw.Length == 0 || !Convert.TryFromBase64String(raw, buffer, out var written))
        {
            return (raw, false);
        }

        try
        {
            var text = _strictUtf8.GetString(buffer, 0, written);
            return text.Any(c => char.IsControl(c) && !char.IsWhiteSpace(c)) ? (raw, false) : (text, true);
        }
        catch (DecoderFallbackException)
        {
            return (raw, false);
        }
    }
}
