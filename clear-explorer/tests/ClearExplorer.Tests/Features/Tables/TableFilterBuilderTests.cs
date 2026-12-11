using ClearExplorer.Features.Tables;

namespace ClearExplorer.Tests.Features.Tables;

public sealed class TableFilterBuilderTests
{
    [Fact]
    public void Build_NoFields_ReturnsNull() =>
        Assert.Null(TableFilterBuilder.Build(new TableQuickFilter(null, "", null, null)));

    [Fact]
    public void Build_PartitionKey_EscapesQuotes() =>
        Assert.Equal("PartitionKey eq 'o''brien'", TableFilterBuilder.Build(new TableQuickFilter("o'brien", null, null, null)));

    [Fact]
    public void Build_RowKeyPrefix_UsesRangeUpToNextString() =>
        Assert.Equal("RowKey ge 'ORD-1' and RowKey lt 'ORD-2'", TableFilterBuilder.Build(new TableQuickFilter(null, "ORD-1", null, null)));

    [Fact]
    public void Build_AllFields_JoinsWithAnd()
    {
        var from = new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);
        var to = new DateTimeOffset(2026, 12, 2, 0, 0, 0, TimeSpan.Zero);

        var filter = TableFilterBuilder.Build(new TableQuickFilter("customer-01", "A", from, to));

        Assert.Equal(
            "PartitionKey eq 'customer-01' and RowKey ge 'A' and RowKey lt 'B' and Timestamp ge datetime'2026-12-01T00:00:00Z' and Timestamp lt datetime'2026-12-02T00:00:00Z'",
            filter);
    }

    [Theory]
    [InlineData("abc", "abd")]
    [InlineData("a", "b")]
    [InlineData("a￿", "a￿\0")]
    public void PrefixUpperBound_Prefix_ReturnsSmallestLargerString(string prefix, string expected) =>
        Assert.Equal(expected, TableFilterBuilder.PrefixUpperBound(prefix));
}
