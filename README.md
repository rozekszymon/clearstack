![ClearStack: open tools for Azure and .NET. Entra ID, RBAC only, no keys.](assets/banner.png)

# ClearStack

Small, sharp tools for people who build on Azure: C#, Terraform, Bicep and Azure DevOps. Every tool follows the
same three rules:

1. **Entra ID and RBAC only.** No account keys, connection strings or SAS tokens, anywhere. If your account may
   do it in Azure, the tool can; if it may not, the tool tells you which role is missing.
2. **Local first.** Tools run on your machine with your own sign-in. Nothing is hosted, nothing phones home.
3. **Clear.** One job per tool, readable code, tests, and docs with real measurements.

## Tools

| Tool | What it does | Status |
| --- | --- | --- |
| [ClearExplorer](clear-explorer/) | Browse Storage tables, blobs and queues, Cosmos DB tables, Service Bus (peek, dead letters, resubmit) and App Service settings. Shows your roles when access is missing, refreshes after PIM. Windows `.exe`, macOS `.app`, or a `dotnet tool`. | 0.5 |
| [ClearMap](clear-map/) | A map of your repository next to a coding agent: click an element, order a change, review it as a before/after picture, approve or reject. Graph, Cards and 3D views, live agent work in green, a chat that warns before it gets in another session's way, review on your phone. Local, Node 22, runs on your own Claude Code sign-in. | 0.2 |

![ClearMap: Graph, Cards and 3D of one project](clear-map/docs/views.gif)

## Install ClearExplorer

- **Windows:** download `ClearExplorer-<version>-win-x64.zip`, unzip, run `ClearExplorer.exe`. No .NET needed.
- **macOS:** build `ClearExplorer.app` with [`clear-explorer/scripts/package/mac.sh`](clear-explorer/scripts/package/mac.sh)
  (Apple Silicon: `osx-arm64`, Intel: `osx-x64`).
- **Any OS with .NET 10:** `dotnet tool install -g ClearExplorer`, then `clear-explorer`.

Sign in first with `az login` (or let the app open a browser sign-in).

## Security

Found a security problem? Please do not open a public issue: see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © Szymon Rożek
