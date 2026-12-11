namespace ClearExplorer.Platform;

/// <summary>The 400 answers every feature shares.</summary>
internal static class ApiProblems
{
    public static IResult InvalidStorageAccount() =>
        Results.Problem("Not a valid storage account name.", statusCode: StatusCodes.Status400BadRequest);

    public static IResult InvalidCosmosAccount() =>
        Results.Problem("Not a valid Cosmos DB account name.", statusCode: StatusCodes.Status400BadRequest);

    public static IResult InvalidServiceBusNamespace() =>
        Results.Problem("Not a valid Service Bus namespace name.", statusCode: StatusCodes.Status400BadRequest);
}
