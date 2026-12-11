namespace ClearExplorer.Features.Access;

/// <summary>Where a role lives: Azure RBAC, or the Cosmos DB data plane, which has its own role assignments.</summary>
internal enum AccessPlane
{
    Azure,
    CosmosDataPlane,
}
