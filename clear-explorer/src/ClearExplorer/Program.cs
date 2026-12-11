using ClearExplorer;
using ClearExplorer.Configuration;
using Microsoft.Extensions.Options;

var app = AppHost.Build(args);
app.Lifetime.ApplicationStarted.Register(() => LocalLauncher.Announce(AppHost.LocalUrl(app), app.Services.GetRequiredService<IOptions<ClearExplorerOptions>>().Value));
await app.RunAsync();
