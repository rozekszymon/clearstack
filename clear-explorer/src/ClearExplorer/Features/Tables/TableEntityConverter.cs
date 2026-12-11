using Azure.Data.Tables;

namespace ClearExplorer.Features.Tables;

/// <summary>Flattens table entities into JSON-friendly rows and one ordered column list.</summary>
internal static class TableEntityConverter
{
    private static readonly string[] _systemColumns = ["PartitionKey", "RowKey", "Timestamp"];
    private const string ODataPrefix = "odata.";

    public static (IReadOnlyList<string> Columns, IReadOnlyDictionary<string, string> Types, IReadOnlyList<IReadOnlyDictionary<string, object?>> Rows) Convert(
        IReadOnlyList<TableEntity> entities)
    {
        ArgumentNullException.ThrowIfNull(entities);
        var types = new Dictionary<string, string>(StringComparer.Ordinal);
        var rows = new List<IReadOnlyDictionary<string, object?>>(entities.Count);

        foreach (var entity in entities)
        {
            var row = new Dictionary<string, object?>(StringComparer.Ordinal);
            foreach (var (key, value) in entity)
            {
                if (key.StartsWith(ODataPrefix, StringComparison.Ordinal))
                {
                    continue;
                }

                row[key] = ToJsonValue(value);
                types.TryAdd(key, TypeName(value));
            }

            rows.Add(row);
        }

        var custom = types.Keys.Except(_systemColumns, StringComparer.Ordinal).Order(StringComparer.OrdinalIgnoreCase);
        return ([.. _systemColumns.Where(types.ContainsKey).Concat(custom)], types, rows);
    }

    internal static object? ToJsonValue(object? value) => value switch
    {
        DateTimeOffset date => date.ToUniversalTime().ToString("O", System.Globalization.CultureInfo.InvariantCulture),
        byte[] bytes => System.Convert.ToBase64String(bytes),
        BinaryData data => System.Convert.ToBase64String(data.ToArray()),
        Guid id => id.ToString(),
        _ => value,
    };

    internal static string TypeName(object? value) => value switch
    {
        null => "Null",
        string => "String",
        int => "Int32",
        long => "Int64",
        double => "Double",
        bool => "Boolean",
        DateTimeOffset or DateTime => "DateTime",
        Guid => "Guid",
        byte[] or BinaryData => "Binary",
        _ => value.GetType().Name,
    };
}
