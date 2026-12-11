using ClearExplorer.Features.Tables;

namespace ClearExplorer.Tests.Features.Tables;

public sealed class SelectParserTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(" , ")]
    public void Parse_Empty_ReturnsNullForAllColumns(string? select) => Assert.Null(SelectParser.Parse(select));

    [Fact]
    public void Parse_Columns_AddsKeysFirst() =>
        Assert.Equal(["PartitionKey", "RowKey", "Timestamp", "Status", "Amount"], SelectParser.Parse("Status, Amount"));

    [Fact]
    public void Parse_KeyNamedTwice_KeepsOne() =>
        Assert.Equal(["PartitionKey", "RowKey", "Timestamp", "Status"], SelectParser.Parse("RowKey,Status"));

    [Fact]
    public void Parse_NamesWithOtherCharacters_AreDropped() =>
        Assert.Equal(["PartitionKey", "RowKey", "Timestamp", "Ok_1"], SelectParser.Parse("Ok_1, Bad'Name, a b"));
}
