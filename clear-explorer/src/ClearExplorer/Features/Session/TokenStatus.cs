namespace ClearExplorer.Features.Session;

/// <summary>The Resource Manager token in use: when it was issued, until when it is used, and where it came from.</summary>
internal sealed record TokenStatus(string Account, DateTimeOffset? IssuedAt, DateTimeOffset? ExpiresOn, bool OwnSignIn);
