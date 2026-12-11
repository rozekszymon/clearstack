using System.Text;
using System.Text.Json;

namespace ClearExplorer.Platform;

/// <summary>Reads a few claims from an access token to show who is signed in. Not a validation: Azure does that.</summary>
internal static class JwtClaims
{
    public static string? Read(string jwt, string claim) =>
        ReadClaim(jwt, claim, value => value.ValueKind == JsonValueKind.String ? value.GetString() : null);

    /// <summary>A time claim such as iat or exp, in Unix seconds.</summary>
    public static DateTimeOffset? ReadTime(string jwt, string claim) =>
        ReadClaim<DateTimeOffset?>(jwt, claim, value => value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var seconds)
            ? DateTimeOffset.FromUnixTimeSeconds(seconds)
            : null);

    private static T? ReadClaim<T>(string jwt, string claim, Func<JsonElement, T?> convert)
    {
        ArgumentNullException.ThrowIfNull(jwt);
        var parts = jwt.Split('.');
        if (parts.Length < 2)
        {
            return default;
        }

        var payload = parts[1].Replace('-', '+').Replace('_', '/');
        payload = payload.PadRight(payload.Length + ((4 - (payload.Length % 4)) % 4), '=');
        try
        {
            using var document = JsonDocument.Parse(Encoding.UTF8.GetString(Convert.FromBase64String(payload)));
            return document.RootElement.TryGetProperty(claim, out var value) ? convert(value) : default;
        }
        catch (Exception ex) when (ex is FormatException or JsonException)
        {
            return default;
        }
    }
}
