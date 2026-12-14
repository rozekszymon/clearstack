using System.Text.Json.Serialization;
using Azure.ResourceManager;
using ClearExplorer.Configuration;
using ClearExplorer.Features.Access;
using ClearExplorer.Features.AppSettings;
using ClearExplorer.Features.Blobs;
using ClearExplorer.Features.DevOps;
using ClearExplorer.Features.Discovery;
using ClearExplorer.Features.Preferences;
using ClearExplorer.Features.Queues;
using ClearExplorer.Features.ServiceBus;
using ClearExplorer.Features.Session;
using ClearExplorer.Features.Tables;
using ClearExplorer.Platform;
using Microsoft.Extensions.Options;

namespace ClearExplorer;

internal static class ServiceRegistration
{
    public static IServiceCollection AddClearExplorer(this IServiceCollection services)
    {
        services.AddOptions<ClearExplorerOptions>()
            .BindConfiguration(ClearExplorerOptions.SectionName)
            .ValidateDataAnnotations()
            .ValidateOnStart();

        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
        services.AddProblemDetails();
        services.AddExceptionHandler<AzureExceptionHandler>();

        // Azure SDK clients are thread-safe and hold connections: one per app.
        services.AddSingleton<SessionToken>();
        services.AddResponseCompression(compression => compression.EnableForHttps = false);
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<ListCache>();
        services.AddSingleton(_ => new PreferencesStore(PreferencesStore.DefaultPath));
        services.AddSingleton(sp => new SessionCredential(CredentialFactory.Create(sp.GetRequiredService<IOptions<ClearExplorerOptions>>().Value)));
        services.AddSingleton(sp => new CachingTokenCredential(sp.GetRequiredService<SessionCredential>(), sp.GetRequiredService<TimeProvider>()));
        services.AddSingleton<Azure.Core.TokenCredential>(sp => sp.GetRequiredService<CachingTokenCredential>());
        services.AddSingleton<ArmClients>();
        services.AddSingleton(_ => new OwnSignIn(OwnSignIn.DefaultRecordPath));
        services.AddSingleton<AccessRefresher>();
        services.AddSingleton<DataPlaneClients>();

        services.AddSingleton<SignedInUser>();
        services.AddSingleton<AzureRoleReader>();
        services.AddHttpClient<CosmosRoleReader>();
        services.AddSingleton<AccessService>();
        services.AddSingleton<DiscoveryService>();
        services.AddSingleton<TableBrowser>();
        services.AddSingleton<BlobBrowser>();
        services.AddSingleton<QueueBrowser>();
        services.AddSingleton<ServiceBusCatalog>();
        services.AddSingleton<ServiceBusMessages>();
        services.AddSingleton<AppSettingsReader>();
        services.AddSingleton<ReadOnlyFilter>();
        services.AddHttpClient(nameof(DevOpsAccounts)).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        services.AddSingleton(sp => new DevOpsAccounts(sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(DevOpsAccounts)), DevOpsAccounts.DefaultFolder));
        services.AddHttpClient<DevOpsClient>().ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        services.AddHttpClient<ActivityLogReader>();
        services.AddHttpClient<Features.LogAnalytics.WorkspaceReader>()
            .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        services.AddSingleton<DevOpsReader>();
        return services;
    }
}
