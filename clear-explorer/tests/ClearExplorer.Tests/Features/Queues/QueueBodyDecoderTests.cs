using ClearExplorer.Features.Queues;

namespace ClearExplorer.Tests.Features.Queues;

public sealed class QueueBodyDecoderTests
{
    [Fact]
    public void Decode_Base64Json_ReturnsText() =>
        Assert.Equal(("{\"a\":1}", true), QueueBodyDecoder.Decode("eyJhIjoxfQ=="));

    [Theory]
    [InlineData("hello world")]
    [InlineData("")]
    [InlineData("AAE=")]
    public void Decode_NotBase64Text_ReturnsRaw(string raw) =>
        Assert.Equal((raw, false), QueueBodyDecoder.Decode(raw));
}
