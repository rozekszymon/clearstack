# ClearExplorer

A local Azure explorer for the things you open the portal for ten times a day: **Storage and Cosmos DB
tables, blobs and queues**, **Service Bus queues, topics and dead letters**, and **App Service / Function App
settings**. Built for big estates: hundreds of accounts and tables, and tables with hundreds of thousands of
rows.

It signs in with your own Entra ID account and works through **RBAC only**: no access keys, no connection
strings, no SAS tokens, no secrets on disk. If your account may read it in Azure, ClearExplorer can show it;
if it may not, it tells you which permission is missing, which of your roles apply, and the command that grants
the right one.

![A Service Bus queue with its counts, the peeked messages and the body of the selected one](docs/media/clearexplorer.png)

The screenshots use demo data. [This recording](docs/media/clearexplorer-v0.2.gif) shows version 0.2, with the earlier look,
on a real Azure subscription with 400 tables and 100 000 rows.

## What it does

| Area | You can | Needs (data plane) |
| --- | --- | --- |
| Storage tables | list tables, query by PartitionKey, RowKey prefix and Timestamp range or raw OData, pick columns, load page by page or 10 000 rows at a time, search loaded rows, export JSON or CSV | Storage Table Data Reader |
| Cosmos DB for Table | the same table view on Cosmos DB accounts with the Table API | Cosmos DB Built-in Data Reader (Cosmos DB data-plane role) |
| Storage blobs | browse containers and virtual folders, preview text and JSON (first 64 KB), see metadata, download | Storage Blob Data Reader |
| Storage queues | see approximate counts, peek up to 32 messages, Base64 bodies decoded | Storage Queue Data Reader |
| Service Bus | namespace tree with active and dead-letter counts, peek active or dead-letter (up to 500), search id, subject, body and dead-letter reason, message body and properties | Reader on the namespace (tree and counts), Azure Service Bus Data Receiver (peek) |
| Service Bus writes | resubmit selected or all dead letters, purge active or dead-letter messages; every write asks you to type the entity path | Azure Service Bus Data Receiver + Azure Service Bus Data Sender |
| App settings | list settings of App Services and Function Apps; identity-based connections, Key Vault references and secrets are labelled; secrets stay masked until you click Reveal | a role with `Microsoft.Web/sites/config/list/action`, such as Website Contributor |

Across all of them: **star** any account, table, container, queue, Service Bus entity or app to pin it on top
of the sidebar. Favourites are kept between runs in `~/.clear-explorer/preferences.json` (names and resource
ids only), together with the last subscription you used.

The full list of roles, scopes and why each one is needed is in [docs/rbac.md](docs/rbac.md).

## From a pipeline run to Azure logs

In **DevOps**, open a project's pipelines and choose a run. Filter by result or branch, or search for a commit, author or run number.
Stage icons show the latest run. Selecting a stage opens its last successful run in the displayed history.

Choose **Log Analytics** on a run, select a workspace in the active Azure subscription and use **Link pipeline** to remember it.
The link is local to this profile, subscription, organization, project and pipeline. **Unlink** removes it.
To query without a pipeline, open **DevOps → Log Analytics** directly.

**Run query** reads up to 200 events from AzureActivity, AppExceptions, AppRequests or AppTraces.
Application queries omit message text and request names by default. Choose **Include app messages** before querying
to retrieve up to 2,048 characters per event. Use **Clear results** before screen sharing. Switching tabs clears
the results and resets that choice. Resource names and other metadata can still be sensitive.
The run window adds five minutes on each side, capped at the current time. Other workloads may appear in that window.
ClearExplorer uses your Azure identity to [list workspaces](https://learn.microsoft.com/azure/azure-monitor/logs/manage-access)
and [query Azure Monitor](https://learn.microsoft.com/azure/azure-monitor/logs/api/request-format).
Your workspace must already receive the selected telemetry. Linking does not configure ingestion or grant access.

## When access is missing

A 403 from Azure does not end in a toast. The view shows **No access** with the reason Azure gave, and under it
your access report for that resource:

![No access: the missing permission, your roles and the command to grant it](docs/media/access-denied.png)

- **What you can do here**: every ClearExplorer feature for that resource type, marked ✓ or ✗, with the
  exact operation Azure checks (for example `.../tableServices/tables/entities/read`) and the role that grants
  it. The check evaluates the actions and data actions of your roles, so custom roles are judged correctly,
  and Owner on the subscription is shown for what it is: it manages the account but does not open its data.
- **Your roles here**: every role assignment that applies, with where it sits (this resource, resource group,
  subscription, management group), whether it is direct or through a group, and whether it has a condition.
- **The fix**: for each missing permission, the smallest built-in role and a ready `az` command, scoped to
  that one resource, to send to an owner. Ids are shortened on screen; Copy copies the full command.
- **Cosmos DB** data-plane roles live outside Azure RBAC; they are read and checked too, with the matching
  `az rest` command.

Every resource also has **My access** in the sidebar and in the view header, to check before anything fails.

### After a role change or a PIM activation

![The Access menu with the age of the token, Refresh access and New token](docs/media/access-refresh.png)

[Recorded on Azure](docs/media/clearexplorer-pim-refresh.gif) with the earlier look: waiting for a role to apply, then access granted.

- **Refresh and retry** on a "No access" screen (or **↻ Access → Refresh access** in the top bar) drops what
  ClearExplorer cached: role assignments, lists, tokens and the SDK connections that hold them. The screen then
  tries again every 30 seconds for up to 10 minutes, because Azure can take a few minutes to apply a new role,
  and opens the data as soon as it can.
- **New token** is for roles that come through a group, including PIM for groups. Your token lists your groups,
  and the Azure CLI keeps handing out the same token until shortly before it expires (about an hour). New token
  signs in once in the browser with the same account and tenant, then asks Entra for tokens issued after that
  moment. If the browser signs in another account, ClearExplorer refuses it and keeps the one it had.
- The access report shows PIM roles you are **eligible** for but have not activated, with a link to activate
  them, and active PIM roles with the time they end.
Reading role assignments needs `Microsoft.Authorization/roleAssignments/read`, which Reader includes; without it
the report says the list may be incomplete.

## Fast with big estates

Measured on a test storage account with 403 tables and a 300 000-row table, from a laptop in Poland to West
Europe:

| What | Time |
| --- | --- |
| Open an account with 403 tables (list cached after the first call) | 23 ms in the browser, 1.0 s the first time |
| First page of the 300 000-row table (1 000 rows, 35 KB compressed) | 0.11 to 0.22 s |
| Same page with only two columns picked | 0.10 s, half the bytes |
| Load 100 000 rows (100 pages, streamed into the grid) | 13.6 s, about 1.3 s per 10 000 |
| Scroll through 100 000 loaded rows | steady frame rate, no long tasks, about 50 rows in the DOM |
| Search 100 000 loaded rows | 0.2 s |

How:

- **Token cache.** Every SDK client shares one credential that keeps tokens until five minutes before they
  expire. Without it each Azure CLI token costs a process start, about a second.
- **List cache.** Subscriptions, accounts, tables, containers, queues and Service Bus entities are cached for
  five minutes on the server; concurrent requests for the same list share one call. The ↻ button next to the
  filter, and every Refresh, fetch again.
- **Parallel calls.** Queue counts and topic subscriptions load sixteen at a time; the lists of the other
  sections load in the background after start, so switching sections is instant.
- **Pages, never whole tables.** A table is read one Azure page (up to 1 000 rows) per request, with
  `$select` when you pick columns. Responses are gzip- or Brotli-compressed.
- **Virtual grid.** Only the rows in view are rendered, so 100 000 rows scroll like 100. Arrow keys and Page
  Up/Down move the selection.
- **Stale requests are cancelled.** A new query, Stop, or closing the tab aborts the request still running.
- **Filter reaches into the tree.** The sidebar filter also matches loaded children, so typing a table name
  shows that table with its account, among hundreds.

## Run it

### As an app (Windows, macOS)

![ClearExplorer in its own window on Windows, before the current look](docs/media/clearexplorer-desktop-windows.png)

ClearExplorer also comes as a desktop app: the same interface in its own window, with the local server inside
the app. It listens only on `127.0.0.1` and stops when you close the window. Links to the Azure portal (such as
PIM activation) open in your default browser.

- **Windows:** `ClearExplorer.exe`, one self-contained file (about 57 MB), no .NET needed. It uses the WebView2
  runtime that ships with Windows 10 and 11. Build it with `scripts/package/windows.ps1`.
- **macOS:** `ClearExplorer.app` for Apple Silicon or Intel, built on a Mac with
  `scripts/package/mac.sh osx-arm64` (or `osx-x64`). The script signs it ad hoc; with a Developer ID set
  `CODESIGN_IDENTITY` to sign it for other Macs. An app started from Finder does not see the `AZURE_CONFIG_DIR`
  of your shell, and may not find `az` outside `/usr/local/bin`; if the CLI sign-in is not found, the app falls
  back to a browser sign-in.

### From source or as a .NET tool

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) and an Azure sign-in.

```powershell
az login
dotnet run --project src/ClearExplorer
```

ClearExplorer starts on `127.0.0.1`, prints a link and opens it in your browser. Close it with Ctrl+C.

As a .NET tool:

```powershell
dotnet pack src/ClearExplorer -o ./artifacts
dotnet tool install --global ClearExplorer --add-source ./artifacts
clear-explorer
```

### Options

| Switch | Meaning |
| --- | --- |
| `--port 5077` | fixed local port (default: a free one) |
| `--tenant <tenant id>` | sign in to this Entra tenant instead of the default of your CLI |
| `--read-only` | no purge, no resubmit, no revealing secrets |
| `--no-browser` | only print the link |

### Which account it uses

The credential chain is: Azure CLI, Azure Developer CLI, Visual Studio, then an interactive browser sign-in.
The Azure CLI comes first on purpose, so the account of `az login` wins over an IDE that may be signed in to
another tenant. To keep work and private accounts apart, give each its own CLI profile:

```powershell
$env:AZURE_CONFIG_DIR = "$HOME\.azure-private"
az login
clear-explorer
```

Check `az account show` before you start: ClearExplorer shows every subscription that account can see.

## Safety

- **Local only.** The server listens on `127.0.0.1` and accepts only the `localhost` and `127.0.0.1` host
  names, so another web page cannot reach it through DNS rebinding.
- **Per-run token.** The link carries a random token; every API call must send it back in a header. A page
  in another tab cannot call the API, even on the same machine.
- **No secrets at rest.** Tokens come from your sign-in and live in memory. ClearExplorer writes
  the favourites list (names and resource ids) and, after its own browser sign-in, a record of which account signed in.
  The tokens of that sign-in go to the encrypted token cache of the operating system.
- **Writes need intent.** Purge and resubmit open a dialog where you type the entity path; the server checks
  the same text again. Start with `--read-only` to switch all writes off.
- **Resubmit is send-then-complete.** Each dead letter is sent back first and removed from the dead-letter
  queue after. A failure in between leaves a duplicate, never a lost message. Resubmitting from a topic
  subscription sends to the topic, so every subscription whose filter matches receives the message again: the
  dialog says so.
- **Secrets stay masked.** App settings whose name or value looks like a key, password, SAS or connection
  string are masked; the value is fetched only when you click Reveal and hidden again after 30 seconds.
- **No ids in the status bar.** Subscription ids are replaced with `…`, so screenshots can be shared.

## Limits of this version

- Session-enabled queues and subscriptions are listed with their counts, but peek, purge and resubmit need a
  session receiver, which this version does not open yet.
- Public Azure cloud only (`*.core.windows.net`, `*.table.cosmos.azure.com`, `*.servicebus.windows.net`).
- There is no row count for a table: Azure Table storage has none, and counting means reading every row.
- App settings are read-only; editing is planned behind a separate switch.

## Develop

```powershell
dotnet build ClearExplorer.slnx
dotnet test --solution ClearExplorer.slnx
```

The build treats every analyzer warning as an error (.NET analyzers in `All` mode, SonarAnalyzer, Meziantou,
Roslynator), versions live in `Directory.Packages.props`, and the UI is plain HTML, CSS and JavaScript in
`src/ClearExplorer/wwwroot` with no build step.

To try it on a test environment, [docs/testing.md](docs/testing.md) creates a resource group with a storage
account (shared keys off), a Service Bus namespace (local auth off) and a Function App, and fills them with
sample data through `scripts/seed/seed.cs`; `scripts/seed/bulk.cs` adds a 300 000-row table and 400 small
tables for load tests.

```
src/ClearExplorer
├── Features
│   ├── Access          your roles on a resource (PIM included) and what they allow
│   ├── Session         who is signed in, refresh after a role change
│   ├── AppSettings     settings reader and secret classifier
│   ├── Blobs           containers, folders, preview, download
│   ├── Discovery       subscriptions and resources through Resource Manager
│   ├── Preferences     favourites and the last subscription
│   ├── Queues          storage queue peek
│   ├── ServiceBus      entity tree, peek, purge, resubmit
│   └── Tables          table query (Storage and Cosmos DB) and filter builder
├── Platform            credential and token cache, SDK clients, list cache, session token, error mapping
└── wwwroot             the UI
src/ClearExplorer.Desktop  the app window (Photino: WebView2 on Windows, WebKit on macOS) around the same server
```
