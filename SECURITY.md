# Security

Report a vulnerability through GitHub's private vulnerability reporting on this repository
(Security tab, "Report a vulnerability"). Please do not open a public issue.

The tools are built to need no secrets: they sign in with Entra ID and use Azure RBAC. If you find a place where
a key, connection string or token is stored, logged or shown, that is a bug worth reporting.

## How the tools follow the security-first standard

Audited 2026-12-22 against our standard (RBAC only, least privilege, deny by default, no secrets anywhere).

### ClearExplorer and ClearMap

| Rule | ClearExplorer | ClearMap |
| --- | --- | --- |
| Identity only, no keys | Entra ID sign-in (chained credential), data plane with Azure RBAC data roles; no account keys, SAS or connection strings are read or stored | no Azure access; Claude via the Agent SDK with the user's own sign-in |
| Least privilege | `docs/rbac.md` lists the exact role per feature, Reader for browsing; app settings need `Microsoft.Web/sites/config/list/action`, so use the custom role from `docs/rbac.md`, not Website Contributor | reads and writes only the chosen repository |
| Deny by default (network) | listens on `127.0.0.1` only, `AllowedHosts` = loopback (DNS rebinding), every `/api` call needs the per-run session token (constant-time compare) | listens on `127.0.0.1`, Host header must be loopback, per-run token (constant-time compare) on every API call and file link; `--lan` adds the home-network address for paired devices only (see below) |
| Secrets shown or logged | settings that look like secrets are masked; revealing one is an explicit action that `--read-only` blocks; tokens are never logged | the token lives only in the page; `Referrer-Policy: no-referrer` keeps it out of other sites' logs |
| Browser hardening | CSP (scripts only from the tool, no framing, no inline script), `nosniff`, `X-Frame-Options: DENY`, COOP/CORP same-origin | CSP on the page, sandboxed CSP on repository files (an SVG cannot run script), symlinks cannot escape the repository, same headers |
| Supply chain | central package versions, analyzers as errors | `package-lock.json`; CI for every tool: tests, gitleaks and SHA-pinned actions (`.github/workflows/ci.yml`) |

### ClearLOCH and ClearMotion

| Rule | ClearLOCH | ClearMotion |
| --- | --- | --- |
| Identity only, no keys | uses the sign-ins of the agent CLIs; extra accounts are folders the CLI fills, LOCH never opens the credentials in them | no sign-in and no cloud access |
| Least privilege | agents run with your own permissions; approval prompts are shown to you | serves a fixed list of its own files, read-only; models stay in the browser tab |
| Deny by default (network) | listens on `127.0.0.1`, exact Host and Origin check, per-run token on every call; phone access is off by default and adds a home-network address for paired devices only (see below) | listens on `127.0.0.1` |
| Browser hardening | strict CSP, no framing | static page |
| Supply chain | `package-lock.json`, `npm audit` in CI | `package-lock.json`, `npm audit` in CI |

## What the tools trust

- **ClearMap runs code from the repository it opens.** The map command in `.clearmap/<map>.json` runs at start, also
  with `--view`, and `hooks.review` runs after a verdict. Open only repositories you trust.
- **ClearMap `--lan` is plain HTTP.** Someone who can watch the traffic of that network can read the pairing cookie. A
  paired device stays paired for a year; delete `~/.config/clearmap/lan-secret` and restart to unpair all of them. Use
  it on your home network only.
- **ClearLOCH stage graphs run the check commands you type** in the project folder, with your permissions and without a CLI
  approval. LOCH shows them before the start and never loads a graph or a command from a repository.
- **ClearLOCH approvals guard against mistakes, not against a hostile agent.** Any program under your local account,
  the agents included, can read the page's token and answer a prompt.
- **A phone paired with ClearLOCH can run any command as you.** It types into the agents' terminals and starts check
  commands. The connection is plain HTTP, so someone who can watch that network can copy the device secret and do the
  same. Pairing needs a one-time code and ends after 180 days. Use it on your home network only and switch it off when
  you do not need it.
- **ClearLOCH whole-computer access widens what an agent can read and change.** It is off by default, and the CLI's sandbox
  and prompts stay on.
- **ClearLOCH friends share an encrypted status through a secret GitHub gist.** Anyone with the code can read it. The gist
  address shows the GitHub user name, and old encrypted versions stay in its history.
- **ClearLOCH voice may use the browser vendor's speech service** when the browser cannot recognize the language on the
  device. LOCH asks first. Speech cannot approve a permission.
- **ClearLOCH autopilot runs without you between permission prompts.** The rule to ask before money, deploys and publishing
  is a prompt instruction, not a technical block.

## Open items

ClearMap loads Google Fonts from the internet (allowed in its CSP); bundling the fonts would make it fully
offline. ClearExplorer's app settings feature inherently returns secret values from Azure; keep it behind the custom
role and `--read-only` where only browsing is needed.
