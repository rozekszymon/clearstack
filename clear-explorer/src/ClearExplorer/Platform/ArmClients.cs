using Azure.Core;
using Azure.ResourceManager;

namespace ClearExplorer.Platform;

/// <summary>Holds the Resource Manager client; a new one after a refresh, because a client keeps its token until close to expiry.</summary>
internal sealed class ArmClients(TokenCredential credential)
{
    private ArmClient _current = new(credential);

    public ArmClient Current => Volatile.Read(ref _current);

    public void Reset() => Volatile.Write(ref _current, new ArmClient(credential));
}
