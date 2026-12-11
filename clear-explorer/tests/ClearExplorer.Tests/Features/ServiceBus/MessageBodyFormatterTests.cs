using System.Text;
using ClearExplorer.Features.ServiceBus;

namespace ClearExplorer.Tests.Features.ServiceBus;

public sealed class MessageBodyFormatterTests
{
    [Fact]
    public void Format_Json_IsIndented()
    {
        var body = MessageBodyFormatter.Format(Encoding.UTF8.GetBytes("{\"id\":1}"));

        Assert.Equal(MessageBodyFormatter.Json, body.Kind);
        Assert.Contains("\n", body.Text, StringComparison.Ordinal);
    }

    [Fact]
    public void Format_PlainText_StaysText() =>
        Assert.Equal(new MessageBody(MessageBodyFormatter.Text, "hello"), MessageBodyFormatter.Format(Encoding.UTF8.GetBytes("hello")));

    [Fact]
    public void Format_BrokenJson_StaysText() =>
        Assert.Equal(MessageBodyFormatter.Text, MessageBodyFormatter.Format(Encoding.UTF8.GetBytes("{not json")).Kind);

    [Fact]
    public void Format_InvalidUtf8_IsBase64() =>
        Assert.Equal(new MessageBody(MessageBodyFormatter.Binary, "/wA="), MessageBodyFormatter.Format(new byte[] { 0xff, 0x00 }));
}
