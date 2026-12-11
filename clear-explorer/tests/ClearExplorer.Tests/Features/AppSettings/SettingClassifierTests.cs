using ClearExplorer.Features.AppSettings;

namespace ClearExplorer.Tests.Features.AppSettings;

public sealed class SettingClassifierTests
{
    [Theory]
    [InlineData("ServiceBusConnection__fullyQualifiedNamespace", "sb.servicebus.windows.net", "Identity")]
    [InlineData("AzureWebJobsStorage__accountName", "stdemo", "Identity")]
    [InlineData("AzureWebJobsStorage", "DefaultEndpointsProtocol=https;AccountName=st;AccountKey=abc==", "Secret")]
    [InlineData("Bus", "Endpoint=sb://x/;SharedAccessKeyName=root;SharedAccessKey=abc", "Secret")]
    [InlineData("PartnerApi__ApiKey", "demo", "Secret")]
    [InlineData("Db__Password", "x", "Secret")]
    [InlineData("Reports__SigningSecret", "@Microsoft.KeyVault(SecretUri=https://kv.vault.azure.net/secrets/s/)", "KeyVaultReference")]
    [InlineData("APPLICATIONINSIGHTS_CONNECTION_STRING", "InstrumentationKey=abc;IngestionEndpoint=https://x/", "Secret")]
    [InlineData("Orders__BatchSize", "50", "Plain")]
    [InlineData("FUNCTIONS_WORKER_RUNTIME", "dotnet-isolated", "Plain")]
    public void Classify_Setting_ReturnsKind(string name, string value, string expected) =>
        Assert.Equal(expected, SettingClassifier.Classify(name, value).ToString());

    [Fact]
    public void Classify_IdentityNameWithKeyInValue_IsSecret() =>
        Assert.Equal(SettingKind.Secret, SettingClassifier.Classify("Bus__fullyQualifiedNamespace", "Endpoint=sb://x/;SharedAccessKey=abc"));
}
