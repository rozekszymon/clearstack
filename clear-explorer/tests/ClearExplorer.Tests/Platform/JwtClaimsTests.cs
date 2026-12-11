using System.Text;
using ClearExplorer.Platform;

namespace ClearExplorer.Tests.Platform;

public sealed class JwtClaimsTests
{
    private static string Jwt(string json) =>
        $"e30.{Convert.ToBase64String(Encoding.UTF8.GetBytes(json)).TrimEnd('=').Replace('+', '-').Replace('/', '_')}.sig";

    [Fact]
    public void Read_ClaimPresent_ReturnsValue() =>
        Assert.Equal("Ada Lovelace", JwtClaims.Read(Jwt("{\"name\":\"Ada Lovelace\",\"oid\":\"x\"}"), "name"));

    [Fact]
    public void Read_ClaimMissing_ReturnsNull() => Assert.Null(JwtClaims.Read(Jwt("{\"name\":\"Ada\"}"), "oid"));

    [Fact]
    public void ReadTime_UnixSeconds_ReturnsTime() =>
        Assert.Equal(new DateTimeOffset(2026, 12, 11, 15, 0, 0, TimeSpan.Zero), JwtClaims.ReadTime(Jwt("{\"iat\":1797001200}"), "iat"));

    [Fact]
    public void ReadTime_NotANumber_ReturnsNull() => Assert.Null(JwtClaims.ReadTime(Jwt("{\"iat\":\"soon\"}"), "iat"));

    [Theory]
    [InlineData("opaque")]
    [InlineData("a.!!!.b")]
    [InlineData("e30.bm90IGpzb24.sig")]
    public void Read_NotAJwt_ReturnsNull(string token) => Assert.Null(JwtClaims.Read(token, "name"));
}
