using System.Security.Cryptography;
using System.Text;

namespace ClearExplorer.Platform;

/// <summary>Random secret of one run: only the page opened from the terminal link can call the API.</summary>
internal sealed class SessionToken
{
    public const string HeaderName = "X-ClearExplorer-Token";

    public SessionToken()
        : this(Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32)))
    {
    }

    internal SessionToken(string value) => Value = value;

    public string Value { get; }

    public bool Matches(string? candidate) =>
        candidate is not null
        && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(candidate), Encoding.UTF8.GetBytes(Value));
}
