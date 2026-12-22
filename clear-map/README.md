# ClearMap

Explore a Git repository as a **graph**, a **3D map** or a **grid of cards**. Follow a dependency, see where teammates are working and upvote the cards you want to review first.

![Trace a connection, rotate the 3D map, sort cards by votes and swipe through the review queue](docs/cards-swipe.gif)

## Quick start

With Git and Node.js 20+ installed, run these commands from this directory. Replace the path with your local repository.

```sh
npm ci
node server.mjs --repo "/path/to/repo" --view
```

Open [ClearMap on localhost](http://127.0.0.1:4780/). ClearMap builds a map automatically. In `--view` mode, chat is off. Reviews, notes and votes still save locally.

> **Open only repositories you trust.** If the repository has a `.clearmap/` folder, ClearMap runs the map command written there as soon as it starts, also with `--view`.

- **Follow your agents.** Start [ClearLOCH 0.2.0](../clear-loch/) and import the same project folder. Open **Agents** or append `#agents` to the local map address. Check who is working, waiting for you or finished, then open a session in LOCH. This read-only panel is unavailable on LAN clients and static exports.
- **Review on your phone.** Add `--lan` on trusted Wi-Fi and scan the QR code (plain HTTP, and a paired phone stays paired for a year). Swipe right to accept, up on the picture to skip, or left to request a fix.
- **Choose an agent.** In a clean working tree, replace `--view` with `--full`. Pick Claude Code or [Codex (CLI)](GUIDE.md#codex) in the model menu. Approving a change commits it to a local session branch.

[Full guide](GUIDE.md) · [Custom maps](GUIDE.md#define-a-map) · [Team votes](GUIDE.md#a-team-on-one-map) · [Phone setup](GUIDE.md#on-the-phone) · [Safety](GUIDE.md#safety)
