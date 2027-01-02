# ClearLOCH

Run Codex, Claude Code, Gemini and GitHub Copilot CLI in one local browser window. Give each agent a role, check their work side by side and send a screenshot to one agent or the whole team. Switch between English and Polish in the header.

[Run locally](#run-locally) · [First session](#your-first-session) · [Voice and autopilot](#voice-and-autopilot) · [Stage graphs](#stage-graphs) · [Access and accounts](#access-and-accounts) · [Phone](#use-it-from-your-phone) · [Friends](#friends) · [Approvals](#approvals-and-usage) · [Local data](#local-data-and-trust)

![Simulated ClearLOCH session: Codex, Claude and Gemini work on offline route search and a speech bubble shows the latest message](docs/session.png)

*These screenshots show a simulated session in Harbor, a sample route planner. Codex implements the cache, Claude tests reconnects and Gemini checks the layout. The usage numbers are examples.*

[Three terminals](docs/terminals.png) · [Image previews](docs/previews.png) · [Approval prompt](docs/approval.png) · [Mobile layout](docs/phone.png)

## Run locally

Install **Node.js 22.18 or later**, then install and sign in to at least one [supported CLI](#supported-agents). From the root of your ClearStack checkout on **Windows x64**, run

```sh
cd clear-loch
npm ci --ignore-scripts
npm start
```

Open [127.0.0.1:4801](http://127.0.0.1:4801/). On later launches you can double-click `ClearLOCH.cmd` to open the dashboard in the background. To start in a particular folder, run `node server.mjs "C:\Projects\Example"` from `clear-loch` instead of `npm start`.

Earlier versions were used on Windows x64. Version 0.4 has run only on Linux with simulated agents so far. Other platforms may need a native build of `node-pty`. On Linux, install Python 3, Make and a C++ compiler, then run `npm ci` with install scripts enabled and `npm start`.

## Your first session

1. **Import project → Browse** and select a trusted working folder. Importing registers the path. Agents start only when you launch a task.
2. **Choose the team.** Click an agent to set its role, model, effort and instructions. You can run several copies of the same CLI. Each has its own terminal. The limit is eight agents per task and sixteen live terminals overall.
3. **Describe the task.** Paste or drop up to eight PNG, JPEG or WebP images, up to 10 MiB each and 32 MiB total. Select **Start team**.

Try this in a project with an existing search feature.

> Codex, cache saved routes for offline search. Claude, test a first visit offline, cached results and reconnecting. Gemini, check both route cards at 390 px and 768 px and share a preview. Agree on file ownership before editing. Report what passed and what still needs work.

The agents share the working directory. **Coordinated** gives the first agent the lead. **Parallel** asks agents to split the files. **Analysis only** requests read-only or plan mode where supported. **Stage graph** runs the work in steps with real checks, see [Stage graphs](#stage-graphs). Check the launch settings before starting.

| During a session | Where to go |
| --- | --- |
| Follow the work | **Side by side** shows live terminals. **Chat** shows each agent’s current step when available, time since a terminal change and time since their latest post. New tasks ask agents for a plan and updates about once a minute when there is news. **Preview** refreshes when an agent publishes an image. |
| Find active work | Project counters show how many sessions report work. **Recent sessions** keeps sessions in creation order as agents change state. **Sessions** defaults to this project. Choose **All projects** to search across projects. |
| Review a result | **View result** opens the agent’s latest preview or its terminal. **Accept** and **Request changes** prepare an editable message for that agent. Check the draft, then select **Send**. |
| Check on quiet agents | After three minutes without new information, **Ask for an update** prepares a draft. Pick an agent if several are quiet. Change the interval in **Settings**, switch it off or snooze a reminder for ten minutes. |
| Change direction | Choose an agent or **Everyone in LOCH** under **Message to**. Send with Ctrl+Enter. LOCH shows which copies will wait. Slash commands go to one agent at a time and require resolving any pending approval or draft first. |
| Share screenshots | Paste an image into the message field, drag it onto the panel or choose **Attach image**. Click a thumbnail to enlarge it or **×** to remove it. You can send images without text. |
| Change reasoning effort | **Effort** shows the proposed command. Check the agent's terminal for confirmation. A CLI may remember this choice. |
| Recover a stalled terminal | **Retry → Reconnect** restores the view. **Restart agent** replaces only that process. The replacement gets the original task, screenshots and shared chat. Restarting can interrupt work and consume more quota. |

The small robots show what each CLI is doing. Each CLI has its own head shape, and the light from below is its state: blue works, orange needs you, green has finished and grey waits. A speech bubble shows the start of a real message from the session. A letter flies between them when a new message arrives. They read the same status as the rest of the page, so they never claim work that the terminal does not report.

### Compare the work

**Message to** suggests a single recipient using the text, configured roles and agent availability. You choose the recipient. **Ask /btw** prepares a side question for [Codex](https://developers.openai.com/codex/cli/slash-commands/) or [Claude Code](https://code.claude.com/docs/en/interactive-mode#side-questions-with-btw). Check the answer in that terminal and return to the parent conversation before sending instructions. Side questions still use tokens.

**Chat** shows the last 40 local messages per room in this tab, including delivery to each terminal. Terminal delivery does not confirm that an agent read the text. Command bodies, attachment paths and image data are omitted from this history. **Clear my messages** removes the tab's receipts. LOCH keeps them out of agent prompts. If a terminal already has a visible draft, use **View draft** to check it first.

**Send** handles each recipient separately. A working Codex with an empty editor can receive guidance immediately. Other busy agents and terminals with a draft or approval get a queued copy. Additional notes for that recipient join the same queue. You can cancel before dispatch. The room must be visible and the same agent must return to a clear, idle prompt. A restart, page reload or 15-minute timeout cancels the queue. Commands are never queued. If delivery is **Unconfirmed**, check the terminal before retrying. LOCH never retries a paste automatically.

**Task coordinator** applies to the next task. Within a running team, **Draft handoff** prepares a request for the agents to agree on a new lead. It preserves permissions and file ownership.

**Usage → Solo vs team** compares cumulative readings for the current agent runs with your measured solo total. In a single-agent room, **Save solo reading** keeps a snapshot for the project until this page is reloaded. You can also enter a total yourself. Compare matching work and cache accounting. Partial counts show which totals are missing. No comparison starts a model run.

The robots follow progress indicators from the CLI. The team picture combines matching agent slots across the selected project. A session shows only its own agents. A terminal waiting for input, reporting a quota limit or showing a completed result has a robot that is not working. A frozen progress indicator stops counting as work after 15 seconds. A CLI that works silently may look idle.

Open **Preview** to compare the latest images agents have shared. Click a card to enlarge it. In this example, the sunset card has a lighter background behind the “Saved offline” badge.

![Codex and Gemini previews of the Beacon Bay and Sunset Cove route cards in Harbor](docs/previews.png)

To request the same change on both cards, select **Everyone in LOCH**, paste the screenshots and check the recipient count before sending. Each message accepts up to eight PNG, JPEG or WebP images, up to 10 MiB and 32 megapixels each, with a combined limit of 32 MiB.

ClearLOCH saves each image once in the room folder and sends its local path to the selected terminals. Agents need image support and permission to read those files. You can switch rooms without losing a draft in the same tab. Reloading clears unsent drafts.

<details>
<summary>See the three terminals side by side</summary>

**Chat** shows what agents share with the room. **Side by side** shows their individual terminal output, including test results and layout checks.

![Separate simulated terminal output for Codex, Claude and Gemini in the same ClearLOCH session](docs/terminals.png)

</details>

## Voice and autopilot

Say what you want and let the team take it from there. Open the voice panel with the microphone button, describe the goal and say **start**. LOCH picks the **Autopilot** graph, starts the agents and reads their messages aloud.

![The voice panel with a spoken goal and the two agents ready to start](docs/voice.png)

![The autopilot loop: proposal, discussion, build, tests and verdict, then another round until the goal is reached](docs/autopilot-loop.png)

One agent proposes the next step and another looks for its weak points. The first one builds it, your check command tests it, and the second one judges the result against the goal. If something is still missing, a new round starts with the results of the earlier ones. ![Codex fixes the build on its second attempt while Claude waits for its turn. A speech bubble shows its last message.](docs/autopilot.png)

The loop ends when the judging agent reports that the goal is reached, or at the limit you set. The defaults are 5 rounds, 40 agent runs and 4 hours.

The agents settle reversible choices themselves. They stop and ask when they lack access, or when a step costs money, deploys, publishes or cannot be undone. That rule is an instruction in their prompt. The hard stop is the CLI's own permission prompt, which autopilot leaves on, so a run can wait for you in **Approvals**. Autopilot uses a lot of quota. Set the limits before a long run.

| Say | What happens |
| --- | --- |
| **start** | Starts the described task |
| **send** | Sends your message to the running session. If the graph is waiting for you, it becomes your answer. |
| **start over** | Clears the text |
| **quiet** | Stops the reading |

Speech never approves a permission. Recognition uses the browser's [Web Speech API](https://developer.mozilla.org/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API). LOCH asks for on-device recognition first. When the browser has none for your language, the audio may go to the browser vendor's speech service, and LOCH asks for your consent before the first use. If your browser has no speech recognition, type or use your keyboard's dictation.

## Stage graphs

Choose **Collaboration → Stage graph** when the task has more than one step and you want to stop passing results between agents by hand. LOCH starts every stage as soon as its inputs are ready, runs your check command itself and sends a failure back to the stage that can fix it.

![A stage graph with two parallel designs, one decision, a user approval, build, tests and review. Dashed arrows show where each failure returns.](docs/stage-graph.png)

Four templates fill in the stages. You can edit every one of them.

| Template | Stages |
| --- | --- |
| **Autopilot** | Proposal, discussion, build, tests when a command is known, verdict, repeated in [rounds](#voice-and-autopilot) |
| **Architecture** | Requirements, two independent designs in parallel, one decision, your approval, build, tests, review |
| **Bug repair** | Reproduce, patch, tests, review |
| **Quick loop** | One agent works until the command passes or its attempts run out |

A stage is an **Agent**, a **Command** or **Your decision**. Click it to set the agent, the instructions, the stages it starts after, the number of attempts and where each failed outcome returns. Write the **Acceptance criteria** once and every stage receives them.

![The stage editor with the Build stage selected](docs/graph-editor.png)

### How a run moves

1. Each stage starts a fresh CLI process. It receives the task, the criteria and short results from the stages before it, not the whole conversation. Stages that use different agents can run at the same time. Two stages with the same agent take turns, so add a second copy of a CLI to run them in parallel.
2. The agent ends by writing a small JSON report with an outcome and a summary. LOCH closes that terminal and starts what comes next, usually within half a second.
3. A command passes only with exit code 0. A failure returns with its output, and only the target stage and the work built on it run again. In this example the empty export lost its headers, so **Tests** returned to **Build**.
4. When the same failure comes back after a repair, the next prompt says so and asks for a different cause.
5. An unknown outcome is rejected. It never counts as approval.

![Build is on its second attempt with the output of the failed test](docs/graph-return.png)

The graph stops and asks you when an agent is blocked, closes without a report, or reaches a limit on attempts, runs or time. Answer in the note field and continue from that stage. Waiting for you does not use the time limit. Runs that need you also appear in **Approvals**.

![Design approval shows the decision, the rejected option and the files to change](docs/graph-approval.png)

Progress is saved after every step in `rooms/<session>/graph.json`. After a LOCH restart the finished stages stay finished and the interrupted one waits for **Resume**. **Return to this stage** sends the work back to any stage with your note. **Reuse task** copies the graph to a new task.

Check commands run in the project folder with your permissions, without a CLI approval prompt, and stop after ten minutes. The editor lists them before you start. LOCH suggests a command from files such as `package.json` and never loads a graph from a repository. An agent can edit the tests that your command runs, so keep a review or **Your decision** at the end of important work.

So that handing over a report does not need a permission each time, LOCH gives Codex (`--add-dir`) and Claude Code (`--add-dir` and an `Edit` rule) access to the session's `reports` folder only. Gemini and Copilot may ask. Other permission prompts work as usual. Read-only and plan modes cannot write a report, so a graph needs the standard mode.

The design follows the harness, loop and graph split described in [this guide](https://x.com/rel1vs337/status/2131402716123406647).

## Access and accounts

![ClearLOCH connects your browser and a paired phone to agents on separate accounts, and shares an encrypted status with friends through a secret gist](docs/access.png)

**Whole computer.** By default an agent works in the project folder. Switch on whole-computer access in the agent's settings when a task spans several folders, or add **Whole computer** as a project to start in your home folder. LOCH adds the extra directories with the CLI's own option. The sandbox and the permission prompts stay on.

**Separate accounts.** In **Settings** you can add named accounts for Codex and Claude Code and choose one for each agent, for example work and personal. The CLI opens its own sign-in. Each account is a folder that LOCH passes as [`CODEX_HOME`](https://learn.chatgpt.com/docs/config-file/environment-variables) or [`CLAUDE_CONFIG_DIR`](https://code.claude.com/docs/en/authentication). LOCH never opens the credentials inside. Two Claude Console sign-ins without an API key are not kept apart, so use this for subscription accounts.

**Automatic power.** With **Effort** set to automatic, an agent works at full strength by default. In a stage graph an agent can report that the next step is trivial, and that step runs at a lower effort. A retry after a failure always goes back to full strength.

## Use it from your phone

Phone access is off until you switch it on in **Settings**. LOCH then opens a second address on your home network and shows a QR code with a one-time code. Scan it with a phone on the same Wi-Fi.

A paired phone can start tasks, write to agents and answer approvals. It cannot browse folders, add projects, manage accounts, change friends or pair other devices. A pairing ends after 180 days.

**Treat a paired phone like your keyboard.** It can type into the agents' terminals and start stage graphs with check commands, so it can run any command with your permissions. The connection is plain HTTP, and someone who can watch the network could copy the phone's secret and do the same. Use it only on a network you trust. Browsers block the microphone on such an address. Use the dictation key on the phone's keyboard. LOCH can still read aloud.

![A session on a phone](docs/phone.png)

## Friends

Friends can see that you are working and on what, and you can see them. Sharing is off by default and needs the [GitHub CLI](https://cli.github.com/) signed in.

![A friend's card with two agents at work](docs/friends.png)

1. Switch on sharing. LOCH creates a secret gist on your GitHub account and shows your code.
2. Tick the projects friends may see by name. For those they also see the current stage and the first line of the task, up to 100 characters. Other work appears without any of that.
3. Send the code to a friend privately and paste theirs.

The status always holds your display name, the agents, their state and the start time. It is encrypted with AES-256-GCM and the key is only in the code. It never contains the rest of a task, messages, files or terminal output. Friends can only look. The gist shows your GitHub user name to anyone with its address, and GitHub keeps its earlier encrypted versions.

## Supported agents

| CLI | Configuration |
| --- | --- |
| [Codex](https://developers.openai.com/codex/cli/) | Use the CLI default or choose a GPT model, reasoning effort, response detail and web search mode. Model details come from the local CLI catalog. |
| [Claude Code](https://code.claude.com/docs/en/setup) | Choose a model ID or alias. Supported versions expose plan mode, verbosity and tool restrictions. Blocking Bash can prevent channel updates. |
| [Google Antigravity](https://antigravity.google/docs/getting-started/) | Install `agy` or set `LOCH_GEMINI_DIR` to its directory. Check available models with `agy models`. ClearLOCH also detects the older Gemini CLI. |
| [GitHub Copilot CLI](https://docs.github.com/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli) | Install the standalone CLI. ClearLOCH skips the VS Code installer shim. |

Rescan in **Settings** after installation. Detection checks programs and versions. Model access, account limits and billing depend on the provider. Each running CLI can consume your quota.

## Follow a team in ClearMap

Open [ClearMap](../clear-map/) on this computer with the same project folder. Click **Agents** to see active sessions and up to three recent sessions. Choose a session to open it here. The map receives only session IDs, timestamps, agent names and statuses. Conversations, approvals and terminal output stay in LOCH.

## Approvals and usage

Open **Details** on the session status bar to see individual agents, drafts, blockers, feedback and permission requests. The bar stays in place as agents change state. **Approvals** counts requests for permission, a reply or a review in the selected project. Switch on **All projects** for the full queue. Usage limits and inactivity stay in the session. Feedback never grants a CLI permission.

An agent can mark its own work complete in the terminal. **Done locally** identifies an explicit local result from the latest channel update. An open terminal, silence or a closed process alone cannot confirm completion. Wording and terminal layout can affect detection. For ordinary questions the composer offers to ask for a reply in LOCH chat. A later channel post is a timing signal, not a read receipt.

- **Approvals** shows recognized permission requests. Check the agent, command and scope. Longer-lived choices require confirmation and are available only when the CLI offers them. For a shortened command or unfamiliar prompt, open the terminal. Handle system dialogs separately.
- **Codex → Approvals** previews the [session permissions command](https://developers.openai.com/codex/cli/slash-commands/). You can ask Codex to review workspace requests automatically or send them to you. Automatic review can deny actions and use extra tokens. Check the result in the terminal. Compatible versions also offer automatic review under **Mode** for future sessions.
- **Usage** displays CLI counters and reads local session metadata for matching Codex, Claude Code and Antigravity sessions. Totals can include cached tokens. In **Context**, the percentage and the colored bar both show how much space remains at the last reading. Unsupported readings stay blank. Use provider reports for billing.

<details>
<summary>See an approval request and its available scopes</summary>

![Codex asks to run the offline test command. The user can allow it once, allow it for the session or decline. Always is unavailable.](docs/approval.png)

</details>

## History and handoffs

In **Sessions**, search by project, task, agent, room ID or summary. **Reuse task** copies the original prompt and screenshots. **Continue** adds editable context from the previous task, summary and recent shared messages, up to 24,000 characters. Review the draft before starting. Permission decisions and private terminal state stay in the previous session.

**Restore team settings** copies an earlier team configuration to the project defaults. Check model availability before relaunching.

## Local data and trust

ClearLOCH listens on `127.0.0.1` and checks the host, origin and a per-run request token. [Phone access](#use-it-from-your-phone) adds a second listener for paired devices only while it is on. Avoid network proxies and run it without administrator privileges. Any program running under your local account can read the page and its token, so it can control the terminals and answer approval prompts. That includes the agents themselves: approvals guard against mistakes, not against a hostile agent.

Agents inherit your environment and permissions. Their providers can receive prompts, files and screenshots through the configured CLIs. ClearLOCH uses the CLI sign-ins and the [accounts](#access-and-accounts) you add. Keep the local data folder private.

- **Windows** — `%LOCALAPPDATA%\ClearStack\LOCH`
- **Other systems** — `~/.local/share/ClearStack/LOCH`

The folder stores project paths, settings, tasks, screenshots and room history. Regular rooms use SQLite. An optional adapter can display older VFX project channels. Closing the tab leaves agents running. Restarting the server keeps saved records but ends the live terminals.

## Development

From `clear-loch`, run `npm test`. The suite uses temporary folders and simulated launches. It covers project import, stage graphs, autopilot rounds, voice commands, accounts, phone pairing, friends, parallel agents, request checks, approvals, terminal I/O, usage counters and channel isolation. It sends no tasks to AI accounts. Node 22 may print an experimental SQLite notice.

[ClearStack](../README.md) · [MIT license](../LICENSE) · [Security](../SECURITY.md)
