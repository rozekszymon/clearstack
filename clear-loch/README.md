# ClearLOCH

Run a team of coding agents in one local browser window. Give each agent a role, follow their terminals side by side, and send a message to one agent or the whole room. Switch between English and Polish in the header.

[Run locally](#run-locally) · [First session](#your-first-session) · [Approvals](#approvals-and-usage) · [Local data](#local-data-and-trust)

![A ClearLOCH demo with Codex and Claude coordinating an offline search feature](docs/session.png)

*Example session with simulated agents. The chat contains messages they shared with the room. Each terminal has its own output.*

## Run locally

Install **Node.js 22.18 or later**, then install and sign in to at least one [supported CLI](#supported-agents). From the root of your ClearStack checkout on **Windows x64**, run

```sh
cd clear-loch
npm ci --ignore-scripts
npm start
```

Open [127.0.0.1:4801](http://127.0.0.1:4801/). On later launches you can double-click `ClearLOCH.cmd` to open the dashboard in the background. To start in a particular folder, run `node server.mjs "C:\Projects\Example"` from `clear-loch` instead of `npm start`.

Windows x64 is the tested platform. Other platforms may need a native build of `node-pty`. On Linux, install Python 3, Make and a C++ compiler, then run `npm ci` with install scripts enabled and `npm start`.

## Your first session

1. **Import project → Browse** and select a trusted working folder. Importing registers the path. Agents start only when you launch a task.
2. **Choose the team.** Click an agent to set its role, model, effort and instructions. You can run several copies of the same CLI. Each has its own terminal. The limit is eight agents per task and sixteen live terminals overall.
3. **Describe the task.** Paste or drop up to eight PNG, JPEG or WebP images, up to 10 MiB each and 32 MiB total. Select **Start team**.

Try this in a project with an existing search feature.

> Codex, add an offline search cache. Claude, cover the offline and reconnect cases in tests. Agree on file ownership in the room before editing. Report what you tested and any remaining risks.

The agents share the working directory. **Coordinated** gives the first agent the lead. **Parallel** asks agents to split the files. **Analysis only** requests read-only or plan mode where supported. Check the launch settings before starting.

| During a session | Where to go |
| --- | --- |
| Follow the work | **Side by side** shows live terminals. **Chat** shows shared messages. **Preview** refreshes when an agent publishes an image. |
| Change direction | Choose an agent or **Everyone in LOCH** under **Message to**. Send with Ctrl+Enter. Answer pending prompts first. Slash commands go to one agent at a time. |
| Share screenshots | Paste an image into the message field, drag it onto the panel or choose **Attach image**. Click a thumbnail to enlarge it or **×** to remove it. You can send images without text. |
| Change reasoning effort | **Effort** shows the proposed command. Check the agent's terminal for confirmation. A CLI may remember this choice. |
| Recover a stalled terminal | **Retry → Reconnect** restores the view. **Restart agent** replaces only that process. The replacement gets the original task, screenshots and shared chat. Restarting can interrupt work and consume more quota. |

Each message accepts up to eight PNG, JPEG or WebP images, up to 10 MiB and 32 megapixels each, with a combined limit of 32 MiB. On send, ClearLOCH saves one copy in the local room folder and passes the file paths to the selected terminals. The agent needs image support and permission to read those files. Drafts stay in the current tab while you switch rooms. Reloading the page clears unsent drafts.

## Supported agents

| CLI | Configuration |
| --- | --- |
| [Codex](https://developers.openai.com/codex/cli/) | Use the CLI default or choose a GPT model, reasoning effort, response detail and web search mode. Model details come from the local CLI catalog. |
| [Claude Code](https://code.claude.com/docs/en/setup) | Choose a model ID or alias. Supported versions expose plan mode, verbosity and tool restrictions. Blocking Bash can prevent channel updates. |
| [Google Antigravity](https://antigravity.google/docs/getting-started/) | Install `agy` or set `LOCH_GEMINI_DIR` to its directory. Check available models with `agy models`. ClearLOCH also detects the older Gemini CLI. |
| [GitHub Copilot CLI](https://docs.github.com/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli) | Install the standalone CLI. ClearLOCH skips the VS Code installer shim. |

Rescan in **Settings** after installation. Detection checks programs and versions. Model access, account limits and billing depend on the provider. Each running CLI can consume your quota.

## Approvals and usage

- **Approvals** shows recognized permission requests. Check the agent, command and scope. Longer-lived choices require confirmation and are available only when the CLI offers them. For a shortened command or unfamiliar prompt, open the terminal. Handle system dialogs separately.
- **Codex → Approvals** previews the [session permissions command](https://developers.openai.com/codex/cli/slash-commands/). You can ask Codex to review workspace requests automatically or send them to you. Automatic review can deny actions and use extra tokens. Check the result in the terminal. Compatible versions also offer automatic review under **Mode** for future sessions.
- **Usage** displays CLI counters and reads local session metadata for matching Codex, Claude Code and Antigravity sessions. Totals can include cached tokens. **Context** estimates the space left from the latest call. The bar shows the amount used. Unsupported readings stay blank. Use provider reports for billing.

## History and handoffs

In **Sessions**, search by project, task, agent, room ID or summary. **Reuse task** copies the original prompt and screenshots. **Continue** adds editable context from the previous task, summary and recent shared messages, up to 24,000 characters. Review the draft before starting. Permission decisions and private terminal state stay in the previous session.

**Restore team settings** copies an earlier team configuration to the project defaults. Check model availability before relaunching.

## Local data and trust

ClearLOCH listens on `127.0.0.1` and checks the host, origin and a per-run request token. Keep it on your machine, avoid network proxies and run it without administrator privileges. Anyone with access to your local account may be able to control its terminals.

Agents inherit your environment and permissions. Their providers can receive prompts, files and screenshots through the configured CLIs. ClearLOCH uses the existing CLI sign-ins. Keep the local data folder private.

- **Windows** — `%LOCALAPPDATA%\ClearStack\LOCH`
- **Other systems** — `~/.local/share/ClearStack/LOCH`

The folder stores project paths, settings, tasks, screenshots and room history. Regular rooms use SQLite. An optional adapter can display older VFX project channels. Closing the tab leaves agents running. Restarting the server keeps saved records but ends the live terminals.

## Development

From `clear-loch`, run `npm test`. The suite uses temporary folders and simulated launches. It covers project import, parallel agents, request checks, approvals, terminal I/O, usage counters and channel isolation. It sends no tasks to AI accounts. Node 22 may print an experimental SQLite notice.

[ClearStack](../README.md) · [MIT license](../LICENSE) · [Security](../SECURITY.md)
