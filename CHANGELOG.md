# Changelog

All notable changes to this repository. Each tool keeps its own detailed changelog in its folder.
Versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Security

- Audit against the security-first standard, documented in [SECURITY.md](SECURITY.md).
- ClearExplorer: Content-Security-Policy (scripts only from the tool, no framing), `nosniff`, `X-Frame-Options`,
  `Referrer-Policy: no-referrer`, COOP/CORP on every response.
- ClearMap: constant-time token comparison, the same security headers, a CSP on the page, sandboxed repository
  files (an SVG cannot run script) and no symlink escape from the repository.
- CI: gitleaks (files and history), SHA-pinned actions, .NET build and tests, ClearMap syntax check and `npm audit`;
  Dependabot for actions, NuGet and npm.

### Added

- ClearMap 0.1 (MVP): a structural map of a repository with a coding agent next to it; changes are made on a
  session branch and reviewed as a before/after map. See [clear-map/README.md](clear-map/README.md).
- ClearMap: dense maps laid out with ELK (layered, orthogonal routes) and focus on hover or selection; a view-only
  mode, a comparator of two commits, `--export` of the whole map as one static page, and notes with files on an
  element, saved to the repo's inbox. elkjs (EPL-2.0) is listed in `clear-map/THIRD-PARTY-NOTICES.md`.
- ClearExplorer 0.5: desktop app for Windows (`ClearExplorer.exe`, one self-contained file) and macOS
  (`ClearExplorer.app`), next to the `dotnet tool`. See [clear-explorer/CHANGELOG.md](clear-explorer/CHANGELOG.md).
