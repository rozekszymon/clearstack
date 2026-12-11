namespace ClearExplorer.Features.Tables;

/// <summary>Where a table lives: Azure Storage or Azure Cosmos DB for Table. Both speak the same Table API.</summary>
internal enum TableSource
{
    Storage,
    Cosmos,
}
