using System.Text;

namespace ClearExplorer.Features.Blobs;

/// <summary>Decides whether bytes are readable text, so binary files are not dumped into the preview.</summary>
internal static class TextSniffer
{
    private static readonly UTF8Encoding _strictUtf8 = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);

    public static string? TryDecode(ReadOnlySpan<byte> bytes, bool truncated)
    {
        if (bytes.Contains((byte)0))
        {
            return null;
        }

        // A truncated read can cut a multi-byte character in half: drop up to three trailing bytes before decoding.
        for (var trim = 0; trim <= (truncated ? 3 : 0) && trim < bytes.Length; trim++)
        {
            try
            {
                return _strictUtf8.GetString(bytes[..^trim]);
            }
            catch (DecoderFallbackException)
            {
                // Try again with one byte fewer.
            }
        }

        return null;
    }
}
