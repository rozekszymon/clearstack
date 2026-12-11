using Azure.Data.Tables;
using ClearExplorer.Features.Tables;

namespace ClearExplorer.Tests.Features.Tables;

public sealed class TableEntityConverterTests
{
    [Fact]
    public void Convert_MixedEntities_PutsSystemColumnsFirstThenSortedCustom()
    {
        var first = new TableEntity("p", "1") { ["Zeta"] = 1, ["alpha"] = "x" };
        var second = new TableEntity("p", "2") { ["Middle"] = true };

        var (columns, _, rows) = TableEntityConverter.Convert([first, second]);

        Assert.Equal(["PartitionKey", "RowKey", "alpha", "Middle", "Zeta"], columns);
        Assert.Equal(2, rows.Count);
    }

    [Fact]
    public void Convert_ODataMetadata_IsLeftOut()
    {
        var entity = new TableEntity("p", "1") { ["odata.etag"] = "W/\"x\"" };

        var (columns, _, rows) = TableEntityConverter.Convert([entity]);

        Assert.DoesNotContain("odata.etag", columns, StringComparer.Ordinal);
        Assert.False(rows[0].ContainsKey("odata.etag"));
    }

    [Fact]
    public void ToJsonValue_DateTimeOffset_IsUtcRoundTripText() =>
        Assert.Equal("2026-12-11T13:00:00.0000000+00:00", TableEntityConverter.ToJsonValue(new DateTimeOffset(2026, 12, 11, 14, 0, 0, TimeSpan.FromHours(1))));

    [Fact]
    public void ToJsonValue_Bytes_IsBase64() =>
        Assert.Equal("AQI=", TableEntityConverter.ToJsonValue(new byte[] { 1, 2 }));

    [Theory]
    [InlineData(1, "Int32")]
    [InlineData(1L, "Int64")]
    [InlineData(1.5, "Double")]
    [InlineData(true, "Boolean")]
    [InlineData("x", "String")]
    public void TypeName_Value_ReturnsTableType(object value, string expected) =>
        Assert.Equal(expected, TableEntityConverter.TypeName(value));
}
