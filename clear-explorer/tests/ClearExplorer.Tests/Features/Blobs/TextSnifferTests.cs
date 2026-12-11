using System.Text;
using ClearExplorer.Features.Blobs;

namespace ClearExplorer.Tests.Features.Blobs;

public sealed class TextSnifferTests
{
    [Fact]
    public void TryDecode_Utf8_ReturnsText() => Assert.Equal("zażółć", TextSniffer.TryDecode(Encoding.UTF8.GetBytes("zażółć"), truncated: false));

    [Fact]
    public void TryDecode_NullByte_ReturnsNull() => Assert.Null(TextSniffer.TryDecode(new byte[] { 65, 0, 66 }, truncated: false));

    [Fact]
    public void TryDecode_TruncatedInsideCharacter_DropsBrokenTail()
    {
        var bytes = Encoding.UTF8.GetBytes("abcż");

        Assert.Equal("abc", TextSniffer.TryDecode(bytes.AsSpan(0, bytes.Length - 1), truncated: true));
    }
}
