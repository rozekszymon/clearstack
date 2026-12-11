using Azure.Core;

namespace ClearExplorer.Platform;

/// <summary>The account behind the credential: display name and Entra object id, read from its Resource Manager token.</summary>
internal sealed class SignedInUser(TokenCredential credential)
{
    private static readonly string[] _armScope = ["https://management.azure.com/.default"];

    public async Task<UserIdentity> GetAsync(CancellationToken cancellationToken)
    {
        var token = await credential.GetTokenAsync(new TokenRequestContext(_armScope), cancellationToken);
        var name = JwtClaims.Read(token.Token, "name");
        var objectId = JwtClaims.Read(token.Token, "oid");
        return new UserIdentity(
            string.IsNullOrWhiteSpace(name) ? "signed in" : name,
            objectId,
            JwtClaims.Read(token.Token, "upn") ?? JwtClaims.Read(token.Token, "email"),
            JwtClaims.Read(token.Token, "tid"),
            JwtClaims.ReadTime(token.Token, "iat"),
            token.ExpiresOn);
    }
}
