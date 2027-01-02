# Changelog

All notable changes to ClearExplorer. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- New look shared by the ClearStack tools: black surfaces, Inter and JetBrains Mono, white main buttons, and counts that glow
  green or orange when they need a look. New app icon.

### Fixed

- `--read-only` and `--no-browser` work as documented. A bare flag was ignored at the end of the line, and stopped the
  app when another switch followed it, so `--read-only` started the app with writes on.

## [0.5.0] - 2026-12-11

### Added

- Desktop app: `ClearExplorer.exe` for Windows (one self-contained file, no .NET needed) and `ClearExplorer.app`
  for macOS (Apple Silicon and Intel), built by `scripts/package/windows.ps1` and `scripts/package/mac.sh`. The
  same server runs inside the app on `127.0.0.1` and stops with the window.
- In the app, Azure portal and Microsoft Learn links open in the default browser; nothing else can be opened.

### Changed

- New icon: a C for Clear (the old one still showed an E).

## [0.4.0] - 2026-12-11

### Added

- Refresh access without a restart: drops cached role assignments, lists, tokens and SDK clients. On a
  "No access" screen it then retries every 30 s for up to 10 minutes until Azure applies the role.
- New token: a token issued now, for group-based roles and PIM for groups. Uses ClearExplorer's own browser sign-in
  for the same account and tenant (asked once), refuses another account.
- PIM in the access report: eligible roles not activated yet, with a link to activate them; end time of active
  activations.
- "↻ Access" in the top bar: when the current token was issued and until when it is used.

## [0.3.0] - 2026-12-11

### Added

- Access report per resource: each feature marked allowed or missing with the operation Azure checks, the
  roles that grant it and the smallest built-in role; every role assignment that applies (scope, direct or
  through a group, conditions); a ready `az` command, scoped to the resource, for each missing role.
- Cosmos DB for Table data-plane role assignments in the same report.
- A 403 shows "No access" with the access report in place, instead of a toast; "No access · Why?" in the
  sidebar when a list is denied; "My access" in the sidebar and the view header.
- Problem responses carry the Azure error code.

### Changed

- Cosmos DB tables are listed through Resource Manager, because the data plane returns an empty list instead
  of 403 when the data role is missing.
- ↻ fetches every list past the server cache once.

## [0.2.0] - 2026-12-11

### Added

- Favourites: star accounts, tables, containers, queues, Service Bus entities and apps; starred items are
  pinned on top of the sidebar and kept between runs in `~/.clear-explorer/preferences.json`, with the last
  subscription.
- Azure Cosmos DB for Table accounts, listed next to storage accounts, with the same table view
  (Cosmos DB Built-in Data Reader).
- Table view: column picker (`$select`), "Load 10 000" that streams pages into the grid, Stop, and
  1 000-row pages by default.
- ↻ in the sidebar reloads every list from Azure.
- `scripts/seed/bulk.cs` for load tests (300 000 rows, 400 tables).

### Changed

- Renamed from EasyExplorer to ClearExplorer; the .NET tool is now `clear-explorer`.
- Access tokens are cached until five minutes before expiry, shared by every SDK client.
- Resource, table, container, queue and Service Bus lists are cached on the server for five minutes; Refresh
  bypasses the cache.
- Storage queue counts and topic subscriptions load in parallel; other sections preload in the background.
- Responses are compressed.
- Grids render only the rows in view (virtual scrolling) and move the selection with the keyboard.
- A new query, Stop or closing a tab cancels the request still running.
- The sidebar filter also matches expanded children, such as one table among hundreds.

### Fixed

- Sidebar filter did not hide matching leaf nodes.
- The last subscription was forgotten on every run, because the port, and with it the browser storage,
  changes each time.

## [0.1.0] - 2026-12-11

### Added

- Local explorer served on `127.0.0.1` with a per-run token, packaged as the .NET tool `clear-explorer`.
- Entra ID sign-in through the Azure CLI first, then Azure Developer CLI, Visual Studio and a browser sign-in;
  `--tenant` pins the tenant. No keys, connection strings or SAS anywhere.
- Storage tables: query by PartitionKey, RowKey prefix, Timestamp range or raw OData, paging, search in loaded
  rows, JSON and CSV export, entity detail with property types.
- Storage blobs: containers, virtual folders, text and JSON preview of the first 64 KB, metadata, download.
- Storage queues: approximate counts and peek with Base64 decoding.
- Service Bus: namespace tree with active and dead-letter counts, peek of active and dead-letter messages,
  search, message body and properties, resubmit of selected or all dead letters, purge; every write needs the
  entity path typed in a confirmation dialog and checked again on the server. `--read-only` switches writes off.
- App Service and Function App settings: labels for identity-based connections, Key Vault references and
  secrets; secrets masked until revealed.
- Role guide (`docs/rbac.md`), test environment and seed script (`docs/testing.md`, `scripts/seed`).
