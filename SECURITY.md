# Security

Report a vulnerability through GitHub's private vulnerability reporting on this repository
(Security tab, "Report a vulnerability"). Please do not open a public issue.

The tools are built to need no secrets: they sign in with Entra ID and use Azure RBAC. If you find a place where
a key, connection string or token is stored, logged or shown, that is a bug worth reporting.

## How the tools follow the security-first standard

Audited 2026-12-11 against our standard (RBAC only, least privilege, deny by default, no secrets anywhere).

| Rule | ClearExplorer | ClearMap |
| --- | --- | --- |
| Identity only, no keys | Entra ID sign-in (chained credential), data plane with Azure RBAC data roles; no account keys, SAS or connection strings are read or stored | no Azure access; Claude via the Agent SDK with the user's own sign-in |
| Least privilege | `docs/rbac.md` lists the exact role per feature, Reader for browsing; app settings need `Microsoft.Web/sites/config/list/action`, so use the custom role from `docs/rbac.md`, not Website Contributor | reads and writes only the chosen repository |
| Deny by default (network) | listens on `127.0.0.1` only, `AllowedHosts` = loopback (DNS rebinding), every `/api` call needs the per-run session token (constant-time compare) | listens on `127.0.0.1`, Host header must be loopback, per-run token (constant-time compare) on every API call and file link |
| Secrets shown or logged | settings that look like secrets are masked; revealing one is an explicit action that `--read-only` blocks; tokens are never logged | the token lives only in the page; `Referrer-Policy: no-referrer` keeps it out of other sites' logs |
| Browser hardening | CSP (scripts only from the tool, no framing, no inline script), `nosniff`, `X-Frame-Options: DENY`, COOP/CORP same-origin | CSP on the page, sandboxed CSP on repository files (an SVG cannot run script), symlinks cannot escape the repository, same headers |
| Supply chain | central package versions, analyzers as errors | `package-lock.json`; CI: gitleaks + SHA-pinned actions (`.github/workflows/ci.yml`) |

Open items: ClearMap loads Google Fonts from the internet (allowed in its CSP); bundling the fonts would make it fully
offline. ClearExplorer's app settings feature inherently returns secret values from Azure; keep it behind the custom
role and `--read-only` where only browsing is needed.
