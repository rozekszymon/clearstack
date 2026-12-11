namespace ClearExplorer.Platform;

/// <summary>Who is signed in, when the token carries it, and when that token was issued.</summary>
internal sealed record UserIdentity(string Name, string? ObjectId, string? SignInName, string? TenantId = null, DateTimeOffset? TokenIssuedAt = null, DateTimeOffset? TokenExpiresOn = null);
