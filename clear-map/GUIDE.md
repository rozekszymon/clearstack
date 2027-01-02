# ClearMap guide

[Quick start](README.md#quick-start) · [Run options](#run) · [Activity](#activity-where-the-work-is) · [Views](#three-views-graph-cards-3d) · [Custom maps](#define-a-map) · [Phone](#on-the-phone) · [Teams](#a-team-on-one-map) · [Safety](#safety) · [GitHub](#review-queue-and-github-since-2026-12-12) · [Changelog](../CHANGELOG.md)

ClearMap draws Git repositories with a built-in extractor or a command that prints JSON. Custom maps can describe a module graph, an Azure Service Bus topology or a table of role assignments. The default chat uses the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview). Full mode also supports [Codex](#codex).

![Select a map element, request an edit and review the result](docs/loop.gif)

The recordings in this guide show the earlier colours. The steps are the same.

## The loop

1. ClearMap shows the current state of the map.
2. You click an element (the chat shows what is selected) and type a question or an order.
3. The agent reads and edits files on a session branch `clearmap/<timestamp>`. It has file tools only: no shell, no network, no git.
4. The map redraws against the state the session started from: added, changed and removed elements are marked. The chat lists the changed files and the code diff.
5. **Approve** commits the change on the session branch. **Reject** puts the files back and keeps the attempt in `git stash`. Or type what to change and go round again.

Nothing is pushed. Merging the session branch is yours to do.

## Requirements

- Node.js 20 or newer
- For chat, sign in to [Claude Code](https://code.claude.com/docs/en/setup) or [Codex](#codex). View mode needs neither sign-in.
- A clean working tree in the repository you open (for the chat; `--view` works on any tree)
- Nothing else: with no map in `.clearmap/` yet, ClearMap draws the [automatic map](#first-run-the-automatic-map)

## Run

```
npm install
node server.mjs --repo C:\path\to\repo
```

Then open http://127.0.0.1:4780/.

| Option | Default | Meaning |
| --- | --- | --- |
| `--repo` | current directory | the repository to open |
| `--map`, `-m` | the first one in `.clearmap/` | map id (the file name without `.json`) |
| `--port` | 4780 | port on 127.0.0.1 |
| `--model` | `claude-opus-5-5` (or `CLEARMAP_MODEL`) | model for the agent; also switchable in the header |
| `--view` | off | disable chat and session branches, even with local edits. Reviews, notes and votes can still write files |
| `--lan` | off (or `CLEARMAP_LAN=1`) | also listen on this computer's home-network address, for a phone on the same Wi-Fi (see [On the phone](#on-the-phone)) |
| `--compare A..B --out f.html` | | write a self-contained page with the map diff of two commits (for a PR) and exit |

## Map your own project (`--init`)

```
node server.mjs --repo <your repo> --init
```

- Copies a starter map into `<your repo>/.clearmap/` (folders, files, docs and a "Claude usage" element with tokens per day, skill, hook and ClearMap request from the local Claude Code transcripts, so the map opens at once), the extractor kit `clearmap_kit` (reads the working tree or any commit, builds the document) and `INIT_PROMPT.md`.
- Opens the map with the full agent (`--full`). Its first example, "Read .clearmap/INIT_PROMPT.md and build the real map of this project", has your repo's own Claude Code find what the project is made of, write a read-only extractor with commit support, the map definition (tabs, colours, rules) and check it 1 to 1 against the data. You approve every command in the chat.
- The "Claude usage" element also shows what each commit that changed a skill (`.claude/skills/<name>/SKILL.md`, renames followed) did to the new tokens of one use, e.g. `-47% vs f7b14bf4`; a change that makes a use over 25% dearer on 3 or more uses is a problem. Print every skill's versions: `python .clearmap/clearmap_kit/claude_usage.py`.
- Several computers: create `.clearmap/perf/`. Each computer then writes its numbers, without any prompt text, to `.clearmap/perf/<computer>.json` whenever the map is built; commit those files and every computer's map counts the sessions of all.
- Commit `.clearmap/` with the project; from then on `node server.mjs --repo <your repo>` opens it. Run `--init` again later to refresh `INIT_PROMPT.md` (an existing map is kept).
- The prompt is the method used for the map of a Unity game (its units, powers, effects with films, buildings, levels, refs, bugs, skills, tokens); it is written for any kind of project.

## First run: the automatic map

Open any repository: with no map in `.clearmap/`, ClearMap draws one by itself (Node and git only, a second or two on a
big repo). Its tabs:

- **Folders and imports**: the tracked folders (every file in a small repo), with their languages and file counts, and
  the import links between them (JavaScript/TypeScript, Python, C/C++ includes), counted.
- **Claude setup**: `CLAUDE.md` / `AGENTS.md`, the skills, agents and commands in `.claude/`, and the hooks of its
  settings; a skill with no description is flagged in Problems.
- **Docs**: the docs at the top of the repo.

It reads any commit the same way, so the comparator works on it too. The side panel says how to get a map in the
project's own words: restart with `--init`, and the agent builds it with you from `.clearmap/INIT_PROMPT.md`.

When a map command fails (a missing interpreter, a crash, output that is not JSON), ClearMap still opens: the page says
which command failed, the end of its error and what to do, and **Try again** reads it once more after the fix.
`python` and `python3` stand in for each other when one of them is missing.

## Activity: where the work is

The **Activity** button lights up the cards somebody is working on, from two local sources:

- the Claude Code sessions of this repository (every worktree of it) in the last 24 hours, read from their transcripts
  in `~/.claude/projects`: the files each session edited. A session that wrote in the last 10 minutes is **live**:
  its cards get a green frame and a „now” chip;
- the commits of the last day, 3 or 7 days on every local branch and remote: amber.

The panel lists the sessions (title, how long ago, files edited, branch) and the commits; pick one to see only its
cards, and the map moves to them; a picked session has **Ask Claude what it changed**, which sends the chat a
question with its files and folder (in view mode it copies the question for any Claude window). An element's panel
lists the sessions and commits that touched it. Files are matched
to elements by the paths an element names (`path`, `files`, `thumb`, `media`, and paths in its `props`); a file that
more than 12 elements name (a shared list, a shared picture) is left out. Nothing leaves the computer;
`ui.activity: false` turns it off, `ui.activity.hours` sets the session window.

Live work is green everywhere, with Activity on or off: a card a running session edits now gets a green edge and a
„now” chip on the graph and in Cards (Cards also put it in Waiting for you). The **Chat** tab shows a **Now running**
strip: each live session (other than the map's own chat), its branch, and the cards it touches as chips that open them.
Before an order is sent, ClearMap checks it against that work: if a live session is editing the picked element or a
path the text names, one line says which session and what, with **Wait** (the text stays in the box) and **Send
anyway**. A question (ending with „?”, or starting with an asking word of the map's language) is never held.

![Live work in green, the phone QR at first run, Now running in the chat and the check before an order](docs/live_chat.gif)

## Three views: Graph, Cards, 3D

![Graph, Cards and 3D of one map: the switch, Waiting for you, a card's panel](docs/views.gif)

The **Graph | Cards | 3D** switch at the start of the tabs shows the same elements three ways; none replaces another.
When the links crowd the graph, Cards show a grid of plain cards: a picture or the first frame of a film, the name, the kind, a one-line state and the chips (verdict, the
map's own tags, film, problems, links). No lines. Every tab, the search, the comparison and Activity work the same; a
click opens the same element panel. What needs a person goes into one **Waiting for you** section on top (live
work, To fix, errors, a change in the comparison, the map's attention tags); below, the rest is grouped by kind, and
inside a group the order is: live
work, To fix, errors, a change in the comparison, the map's own attention tags (`ui.cards.attentionTags`), a picture or
film without a verdict, To do; then the newest (`updated` or `at` on an element, else its last verdict). A group shows
12 cards (`ui.cards.perGroup`) and „Show all”. On a phone the cards are one column of rows, picture on the left.
The browser remembers the last choice (the 3D button on the map is the same switch); `ui.view` (`graph`, `cards` or
`3d`) is the first view of a map. Card sizes came from a Gemini layout: 220 px columns, 14 px gaps, 128 px pictures.

## Links and keys

Picking a card writes `#e=<id>` into the address: send that link and it opens with the same card picked, in a tab that
shows it (the 🔗 button copies it). `/` jumps to the search, Esc closes, `+ − 0` and the arrows move the map, `V` steps through graph, cards and 3D.


## Define a map

A map is a file `.clearmap/<id>.json` in the repository:

```json
{
  "title": "Service Bus topology: who sends, who listens",
  "command": ["python", ".clearmap/service_bus_topology.py"]
}
```

The command runs in the repository root and prints one JSON document:

```json
{
  "entities": [
    {"id": "topic:orders", "kind": "topic", "label": "orders"},
    {"id": "subscription:orders-subscriber", "kind": "subscription", "label": "orders-subscriber", "detail": "source = 'webshop'"}
  ],
  "relationships": [
    {"from": "topic:orders", "to": "subscription:orders-subscriber", "kind": "delivers to"}
  ]
}
```

- `id` must be stable between runs: the diff matches elements by id.
- `kind`, `label` and `detail` are shown on the element; a change in any of them marks it as changed.
- `entities` may also be an object keyed by id.
- Any language works. A working example is in [examples/service-bus-topology](https://github.com/rozekszymon/clearstack/tree/main/clear-map/examples/service-bus-topology).

## Rich maps (since 2026-12-11)

Besides `id`, `kind`, `label` and `detail`, an entity may carry `group` (for filters), `props` (a field table in the details panel; a changed field shows old and new), `thumb` and `media` (repo paths of PNG/JPG/GIF/MP4, shown in the details panel) and `problems`. The document may also hold a top-level `problems` list (`severity` error/warn/info, `area`, `text`, `ids`), shown in the Problems panel. A relationship may carry `label`.

The map definition may add:
- `revCommand`: the command that prints the map of any commit, `{rev}` replaced (default: `command` plus `--rev {rev}`). The header's Compare picks two commits and marks added (green), changed (orange) and removed (red).
- `ui`: `lang` (`en` by default, `pl`), `filters` (`id`, `label`, `groups`, `with`: kinds of neighbours to show too, `then`: kinds shown one step further, next to those neighbours, e.g. the effects of a monster's powers; selecting an element lights both steps), `defaultFilter`, `kindColors`, `examples` (starter prompts: a list, or an object keyed by entity kind with `"*"` as the fallback and `{label}` for the selected element), `bugKinds` (entity kinds shown as linked bugs in an element's Problems, default `["bug", "issue"]`), `queueKinds` (what the review queue shows, in that order), `filmFirstKinds` (kinds whose film comes before the picture), `text` (the map's own words over the built-in ones, e.g. `{"addPrompt": "+ image prompt"}`), `activity` (`false`, or `{"hours": 48}`), `view` (`graph`, `cards` or `3d`, the first view), `cards` (`attentionTags`: tags that mean waiting for a person; `perGroup`), `live.binary` (folders of the live preview served as plain bytes).
- `inbox.lang`: the words of a saved note (`en` by default: `note.txt`; `pl` keeps the Polish `notatka.txt` format some repos' tools read).
- Entity `usage` (optional): `{prompts, fresh, tokens, last}`, what Claude's work on this element cost; shown as a `◆ 12k` chip and a line in the panel. The starter kit fills it from the transcripts for folders and docs (see `clearmap_kit/claude_usage.py`, `work`).
- `ui.live` (since 2026-12-12): a live preview instead of films. `dir`: a folder of the repo with a web build and its `index.html` (e.g. a game's own models and clips); an element whose `media` holds `<dir>/index.html#…` shows that build in its panel, one frame kept for all elements and told what to show by `postMessage({[message]: hash})`. `message` (default `live`): the key the build listens for; `roots`: more folders (relative to the main working tree) where a build kept out of git may sit; `command`: how to build it, shown when it is missing. The map's server serves the folder at `/live/`, read-only, in a CSP sandbox with an origin of its own: the build cannot reach the chat's token or the API, and its files answer only that sandboxed origin. Opened as a file, the panel shows `<dir>/<model>.jpg` instead.
- `agent`: extra lines for the agent's system prompt (the repo's rules for changes made from the map).


## How it works

- `server.mjs` runs the map command once on the clean tree (the base) and again after every agent turn, compares the two by id and serves the result.
- `public/index.html` lays the graph out in columns (longest path from a source), draws it as SVG and keeps the selection.
- Each message goes to the Agent SDK `query()` with the selected element as context, `permissionMode: acceptEdits`, and only Read, Glob, Grep, Edit and Write allowed.

## Safety

- The server listens on 127.0.0.1 only, rejects other Host headers, and its API needs a per-run token. With `--lan` it
  also listens on the computer's own home-network address (not 0.0.0.0) and answers there only to its own IP or host
  name and only to a paired device (see below).
- Uploads are capped (12 files a message, 80 MB a file, names sanitised) and a verdict note at 4,000 characters.
- The usage statistics in the starter kit mask API keys, tokens and passwords before the map is exported to HTML.
- The map command (`command`, `revCommand`) and `hooks.review` are code from the repository. ClearMap runs the map command as soon as you
  open the repository, also with `--view`: open only repositories you trust.
- `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` are removed from the agent's environment, so it always runs on the local Claude Code login.

## On the phone

<img src="docs/phone_cards.gif" alt="Cards on a phone: one column, a tap opens the card" width="260" align="right">

Start the map with `--lan` (or `CLEARMAP_LAN=1`) and a phone on the same Wi-Fi can use it:

1. The server prints a pairing link `http://<lan-ip>:<port>/?pair=<secret>` and its QR code at start; the map on the
   computer shows the same QR at once in the first-run panel (and under the **Phone** button in the header).
2. Scan it with the phone camera. The link sets a cookie (a year, HttpOnly, SameSite=Lax) and drops the secret from
   the address bar; from then on the phone opens `http://<lan-ip>:<port>/` directly, also after restarts.
3. Every request on the home-network address needs that cookie; the API also needs the per-run token, as on
   loopback. Without the cookie nothing works, not even the page, the scripts or the files: the chat can run the
   agent on the computer.
4. The secret lives in `~/.config/clearmap/lan-secret` (mode 600). Delete the file and restart to unpair every device.

It is plain HTTP on the home network: anyone who can watch the Wi-Fi traffic could read the cookie. Use it on a home
network you trust, not on public Wi-Fi.

On a narrow screen (under 760 px wide, or under 500 px high) the page turns into a phone layout: the header scrolls
sideways, a bar of big buttons at the bottom (Map, Swipe, Questions, Tasks, Chat), the element panel and the chat over
the whole screen, the map panned with one finger and zoomed with two. **Swipe** is the review queue as cards: drag
right to accept, left to mark "to fix" (the note opens), up or down on the picture for the next or the previous one;
the next card waits underneath, every verdict can be undone from the toast for 5 s, and the buttons stay for those who
do not swipe. The swipe works with a mouse too.

![Swipe review on a phone: right accepts, left marks to fix](docs/phone_swipe.gif)

## A team on one map

Several people can judge the same map, each with their own verdict, answer and vote:

- Name the team in the map's config: `"ui": { "team": ["Ana", "Ben"] }`. The first name owns every verdict and answer
  given before the team existed. Without `ui.team` the map stays a one-person map, as before.
- **Who judges is the Claude account signed in on the computer that runs the map's server** (`~/.claude.json`, matched to `ui.team` by its display name or e-mail): nobody can judge under someone else's name, and a phone on the same Wi-Fi judges as that account. Each teammate runs the map on their own computer and shares verdicts through git. Only with no Claude account signed in does the page fall back to asking:
- Each browser or phone picks its name once (**Who is judging?**, asked at the first verdict, answer, vote or swipe;
  a name not on the list can be typed). It is kept in that browser only (`localStorage`), no passwords: the map trusts
  whoever holds the device, as before. Change it with the name chip in the header, the review queue or the questions.
- Verdicts (To do, To fix, Tested, Accepted) and answers are kept per person in `.clearmap/<map>.reviews.json` and
  `.clearmap/<map>.answers.json` under `by`: `{ "Ana": { "status": "accepted", "note": "", "at": "…" } }`. The top of
  each entry (`status` or `answer`, `note`, `at`, `who`) still holds the latest one, so scripts that read the file go on
  working; `split: true` marks a disagreement (one says Tested or Accepted, another To fix; or two different answers,
  "later" not counted).
- Cards, the element panel and the review queue show everyone as small chips (`Ana ✓`, `Ben ✗`) and **Disagree**
  first. In Cards a disagreement gets its own section on top; the review queue has a **Disagree** button that goes
  through them one by one. Each person's own queue holds what *they* have not judged yet.
- 👍 votes: one per person on a card or a question (a second click takes it back), in `.clearmap/<map>.votes.json`
  (`{ "<id>": ["Ana", "Ben"] }`). Cards sort by votes with the **👍 votes** switch; the questions come most voted first.
- On the same Wi-Fi the team uses one map through `--lan` (see On the phone). A teammate elsewhere can share by git:
  commit the three files (`reviews`, `answers`, `votes`) and pull. When both judged the same element, git may show a
  conflict on it: keep both names under `by`. (A shared server for remote teams is later work.)

## Known limits

- Large maps open at a readable zoom. Trackpad: two fingers pan, pinch zooms; mouse: the wheel zooms, drag pans; keys + − 0 and the arrows; ⤢ shows the whole map. The layout is cached, so a click or a verdict redraws only the cards.
- Questions about live systems ("why is this dead-letter queue growing") need tools the agent does not have yet.

## Used by

- **A Unity RTS**: the whole game as one map (monsters, powers, effects with films, buildings, levels, refs, bugs, skills, tokens), with the repo's own Claude Code in the chat. Its extractors are the worked example of `init/INIT_PROMPT.md`.

## Credits

The idea of a structural view you review instead of a code diff comes from [GitHub Next Projections](https://github.com/githubnext/projections). ClearMap shares no code with it and does not need it.

## License

MIT. Claude and the Claude Agent SDK are Anthropic's; ClearMap is not affiliated with Anthropic.

## Review queue and GitHub (since 2026-12-12)

![Review queue: the film big, a small tree of links, A accept, F to fix, arrows or a two-finger swipe](docs/queue.gif)

![GitHub: the issues tab, the Project board's columns under the verdicts, an issue's panel](docs/github.gif)

- **Review queue** (header, "Review (N)"): every element waiting for a verdict, one at a time, its film big, a small tree of its links, and one primary button: **Accept** (A) filled, **To fix** (F, one line, Enter saves) outlined, **Back** and **Next** (arrows or a two-finger swipe) quiet at the edges; **Esc** closes. Stale films first. Which kinds wait: `ui.queueKinds` (default effect, animation, power, spell, monster, unit, building, level).
- **After a verdict** the map runs `hooks.review` (a command in the main tree, e.g. a script that carries verdicts to a status page) and GitHub, below; what they did shows for a moment at the bottom.
- **GitHub** (`"github"` in the map definition, through the `gh` CLI and your own login, no tokens in ClearMap):

```json
"github": { "repo": "owner/name", "project": { "owner": "owner", "number": 1 },
            "autoIssues": true, "label": "clearmap", "fixStatus": "Todo", "closedDays": 14,
            "titleKinds": ["monster", "unit", "building"] }
```

  - The repo's open issues and those closed in the last `closedDays` are elements of kind `issue` (a tab with `"groups": ["issues"]` shows them), with their column on the Project board, labels and people; an issue links to an element by a line `element: <id>` in its body, or by the element's label in its title (kinds in `titleKinds`).
  - **To fix** on an element opens an issue (its note, the element, `element: <id>`, label `clearmap`) and puts it on the board in `fixStatus`; a second "to fix" comments on it. **Accepted** closes the open issues linked by `element:`.
  - The board (header, "Board") shows the Project's columns under the verdicts; a card's menu moves it to another column on GitHub. An issue's panel links to GitHub.

## Manager: verdicts, board, tags, 3D (since 2026-12-12)

![Side panel: pick an element, give a verdict in one click, open the sections](docs/panel.gif)

![Zoom, the board of verdicts and the 3D view](docs/board_3d.gif)

![The 3D view: every element a ball, links with flowing sparks, turn and zoom with the trackpad](docs/graph_3d.gif)

The side panel follows [docs/UX_PRINCIPLES.md](docs/UX_PRINCIPLES.md): Element and Chat tabs with one scroll area each, the verdict as a segmented control that saves on click, collapsible sections, one primary button.

- **Verdict on every element**: To do, To fix, Tested or Accepted, with a note and its history, saved in `.clearmap/<map>.reviews.json` next to the map definition (commit it with the project). Works with `--view` too.
- **Board** (header): the four columns; "Order Claude" hands one item, or every "To fix", to the agent in the chat. The header counts accepted elements.
- **Tags in the cards**: coloured chips for the verdict, the extractor's own `tags` (an entity may carry `[{"text": "...", "color": "#hex"}]` or plain strings), a film, problems and links. Links of the selected element flow; links that touch a problem or a "To fix" pulse red.
- **Zoom** buttons (+, −, whole map) and a **3D view** (3d-force-graph) of the current tab with particles along the links; its legend (fold it with a click) names the colour of every kind on screen with counts, the verdict colours, and what balls, lines, arrows, sparks and red mean.
- **Send to Claude on every element**: right under the element's head, open: a note, a prompt and pictures (drop, paste or click) go to the repo's inbox (or straight to the chat agent), the element's earlier entries show with "waiting" or "done" and the agent's reply. Its Problems list the linked bugs, clickable.
- **Tokens on every element**: what Claude's work on it cost, from the `usage` field (prompts that read or changed its files, or were sent with it selected).

## Notes and references on an element

A map can declare an `inbox` (`{"dir": "inbox", "kinds": {...}}`). Entries are written in English (`note.txt` with `kind:`, `about:`, `verdict:` lines); `"lang": "pl"` writes the Polish format. `ui.queueKinds` limits and orders the review queue (default: every element with a film or picture); `ui.filmFirstKinds` limits which kinds show the film before the picture (default: all). The details panel then shows a form: a note, a prompt,
pictures and films (drop, paste or pick) and, for effects, a verdict. Saving writes one entry folder
(`<date>_<kind>_<id>/notatka.txt` plus the files) into that folder of the main working tree; the static export writes it
through the browser's folder picker (Chrome, Edge). The map's command reads the entries back, so every element shows its
notes, pictures, the agent's reply (`odpowiedz.txt`) and whether it is done (`zrobione.txt`).

## Cards that hold others, hidden links, lanes (since 2026-12-12)

- `members` on an entity: `[{ "id": "unit:Leszy", "label": "Leszy", "count": 6, "thumb": "img/leszy.png" }]` draws small
  faces with counts inside its card instead of a link to each; a click picks that element, and picking either side
  lights the other.
- `hidden: true` on a relationship keeps it as data (the panel lists it) but the map neither draws it nor lays out by it.
- `lane: "first"` or `"last"` on an entity puts it in a column of its own at the left or right edge, in the order the
  map command printed it (e.g. a game's levels in campaign order before its monsters).

## Questions the map asks (since 2026-12-12)

A map can ask the person things it cannot decide itself: "we talked about X three weeks ago, it never got in, still
want it?". The map command adds `questions` next to `entities`:

```json
"questions": [{ "id": "idea:5bdd", "ids": ["idea:5bdd"], "source": "Notes", "at": "2026-11-30",
  "text": "We talked about smaller maps on 30.11. It never got in. Still want it?", "detail": "What the evidence says",
  "note": "placeholder of the note field", "options": [{ "value": "yes", "label": "Yes", "primary": true }, { "value": "no", "label": "No" }, { "value": "later", "label": "Later" }] }]
```

- A **Questions (n)** button opens them one at a time (1 2 3 answer, arrows skip, Esc closes); an element with a question
  shows it in its panel too. Options default to yes, no, later.
- Answers are kept in `.clearmap/<map>.answers.json` (main tree, next to the verdicts), so nothing is asked twice;
  "later" comes back after `ui.questions.snoozeDays` (default 14). The map command can read the file (an idea answered
  "no" is dropped). With an inbox, "yes" becomes an entry the person's agent works through (`inbox.answerKind`).
- GitHub: `github.ask: { "days": 21, "text": "…{number}…{title}…{days}…" }` asks about open issues nobody touched for
  that many days; "no" closes the issue as not planned, "yes" comments and moves it to `github.fixStatus`.
- The starter kit's `ideas.py` (in `init/starter/clearmap_kit/`) finds ideas in the person's Claude Code prompts and
  docs, asks Claude which got in, and turns the rest into questions: see its docstring.

## Codex

Install the [Codex CLI](https://developers.openai.com/codex/cli/) and run `codex login` on the computer hosting the map. Check `codex login status`. Start in a clean Git repository.

```sh
node server.mjs --repo "/path/to/repo" --full --model codex
```

You can also run with `--full` and select **Codex (CLI)** in the model menu. The CLI uses its configured model and sign-in. Set `CLEARMAP_CODEX_BIN` to an absolute path to the native executable if it is outside PATH.

The selector is shared by clients of one server. Switching agents keeps the same working tree and diff. Each agent has its own conversation. Your next message includes the current selection and attachment paths. PNG, JPEG and WebP files are also sent as images. Approve commits changes locally. Reject stashes them.

ClearMap starts [Codex App Server](https://developers.openai.com/codex/app-server/) over stdio with workspace writes and the untrusted command policy. Codex may run trusted reads without prompting. ClearMap asks for one decision at a time when the CLI requests command or file approval. Additional permission requests are denied. Unsupported interactive requests fail closed. Local Codex policies still apply. The Activity panel and team identity still use Claude Code data.

## Full agent (`--full`)

With a Claude model, `--full` turns the chat into the repository's own Claude Code: it loads the user, project and local settings (CLAUDE.md,
skills, MCP servers) and may run commands. Reading and editing files and using skills run on their own; every command,
MCP call or web request is shown in the chat with Allow, Allow all from now on and Deny. A note on an element has
"Send to the agent now", which sends the note, the prompt and the pictures (saved to the inbox first) straight to the chat.
