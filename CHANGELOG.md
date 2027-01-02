# Changelog

All notable changes to this repository. Each tool keeps its own detailed changelog in its folder.
Versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

- Who judges on a team map is the Claude account signed in on the map's computer (`~/.claude.json`), matched to `ui.team`; nobody judges under another's name.

### Changed

- One look for ClearLOCH, ClearMap, ClearMotion and ClearExplorer: black surfaces, Inter type, white main buttons and light from
  below that shows state (blue works, green passed, orange needs you). New banner, app icon, screenshots and diagrams. Fonts
  ship with ClearLOCH, ClearMotion and ClearExplorer, so those three load nothing from the network for the look.

### Added

- README lists what has not been tested in real use yet.
- ClearLOCH 0.4.0 adds [voice and autopilot](clear-loch/README.md#voice-and-autopilot): say the goal, and the agents propose, discuss,
  build, test and judge in rounds until it is reached or a limit stops them. It also adds separate Codex and Claude accounts,
  optional access to the whole computer, automatic effort, control from a paired phone and an encrypted status for friends.
  The interface has the ClearStack look, with small black glass robots: the light from below shows the real state of each agent.
- ClearLOCH 0.3.0 adds [stage graphs](clear-loch/README.md#stage-graphs). Stages run in parallel where they can, a real command decides whether
  the work passes, a failure returns with its output to the stage you choose, and attempts, runs and time have hard limits.
  Templates cover architecture, bug repair and a quick loop. Progress survives a restart.

### Fixed

- ClearMap: the "Who is judging?" window fits a phone screen.
- ClearLOCH: agents look at the one that is speaking. The blink animation cancelled that movement.
- ClearLOCH: a paired phone can no longer browse the computer's folders or add projects, as the README says. A pairing
  ends after 180 days on the computer too.
- ClearExplorer: `--read-only` and `--no-browser` work as documented. A bare flag was ignored, so `--read-only` started
  the app with writes on.

### Security

- `SECURITY.md` covers ClearLOCH, ClearMotion and ClearMap's `--lan` mode, and says what each tool trusts.
- CI runs the tests of all four tools.
- Screenshots and GIFs show demo data only.

### Added

- [ClearMotion](clear-motion/) adds a local animation studio, portable motion recipes, a Blender FBX converter and a [rig-editing skill](.agents/skills/clear-motion/SKILL.md).
- ClearLOCH 0.2.0 tracks work, feedback, completion and pending approvals by project. The local **Agents** panel in [ClearMap](clear-map/) links to matching sessions without exposing chat or terminal output.
- [ClearLOCH](clear-loch/) brings multiple coding agents into one local dashboard. It supports shared screenshots and chat, interactive terminals, approval prompts, context estimates and session handoffs in English and Polish.

- A team on one map: `ui.team` names the people; each device picks its name once; verdicts, answers and 👍 votes
  are kept per person (`by` in reviews and answers, a new votes file), a „Disagree” chip, section and queue run, cards
  and questions sorted by votes.
- Live work at a glance: the phone's pairing QR in the first-run panel (with `--lan`), cards a running Claude session
  edits now glow green on the graph and in Cards (checked every 30 s), issue cards show their number and board column,
  and the chat has a „Now running” strip plus a check before an order that touches what a live session is editing
  (one line, Wait or Send anyway; questions pass).
- Three views, Graph | Cards | 3D, in one switch at the start of the tabs (the map's 3D button is the same switch; key V
  steps through them; `ui.view` picks the first); Cards put what needs a person in one „Waiting for you” section on top.
- Cards view: a Graph | Cards switch (key V) shows the same elements as a calm grid of plain cards (picture or film
  frame, name, kind, one-line state, chips), grouped by kind, what needs a person first, then the newest; same filters,
  search, comparison and element panel; one column on a phone. Config: `ui.view`, `ui.cards.attentionTags`, `ui.cards.perGroup`.
- Questions can carry pictures: a question's `media` (repo paths) is drawn on its card above the answer buttons, so a
  proposal is judged next to its reference image.

### Changed

- ClearMap colours made calm by the dark-theme rules (Material, WCAG AA): one softened palette for every status colour, a
  map's kind colours mixed a quarter toward grey, neutral header buttons (only Problems and live Activity keep a colour),
  one quiet tint for a picked tab or view, chips as tints instead of solid blocks, a card's side edge for its state only.
  The README GIFs were recorded again with project names masked and pictures blurred.
- ClearMap made project-neutral again: inbox entries are written in English by default (`note.txt`, `kind:`, `about:`,
  ...), `inbox.lang: "pl"` keeps the Polish format some repos' tools read; the review queue takes every element with a
  film or picture unless `ui.queueKinds` names the kinds (and their order); films come first in every panel unless
  `ui.filmFirstKinds` names the kinds; the agent order text and the prompt labels follow `ui.lang`; no game's kinds,
  start script, port or image tool left in the code.

### Fixed

- ClearMap films: `/file` answers byte ranges (206, `Accept-Ranges`), with an ETag and caching, so Safari on a phone plays
  them and a film starts before it has fully arrived; a film's player is released when its card or panel is refilled,
  so films no longer go black after a few dozen cards; a film that fails to load says so, with Retry.

### Added
- ClearMap: the Activity button counts live sessions; on a phone the first steps show once over the map.
- ClearMap header in two rows: the tabs scroll sideways (also with the wheel), the comparator sits at their end.
- ClearMap Activity: "Ask Claude what it changed" on a picked session (copies the question in view mode).
- ClearMap first run: with no `.clearmap/` map, an automatic map (folders and imports, Claude setup, docs) opens at once, with a short how-to in the side panel.
- ClearMap Activity: the cards that this repo's Claude Code sessions (last 24 h, live ones in green) and recent commits touch light up; pick a session or commit to see only its cards.
- ClearMap map errors on the page (the failing command, the end of its error, what to do) with Try again; `python`/`python3` fall back to each other.
- ClearMap links and keys: `#e=<id>` opens the same card, 🔗 copies it, `/` jumps to search.
- ClearMap config: `ui.text` (a map's own words), `ui.activity`, `ui.live.binary`; inbox words for answers to questions.

- ClearMap on the phone: `--lan` (or `CLEARMAP_LAN=1`) also listens on the computer's home-network address; a phone
  pairs once with a QR link (printed at start and shown under the new **Phone** button), kept as an HttpOnly cookie,
  and nothing on that address answers without it (the API also needs the per-run token, the live preview its own path
  key). On a narrow screen the page becomes a phone layout: header scrolling sideways, a bottom bar (Map, Swipe,
  Questions, Tasks, Chat), the panel and the chat full screen, pinch zoom and one-finger pan on the map.
- ClearMap swipe review: the review queue as cards, as in dating apps (right accepts, left marks "to fix" and opens
  the note, up and down move through the queue), with the next card underneath, stamps, undo for 5 s and a first-card
  nudge; checked against the ui-ux-pro-max skill's checklist (`docs/UX_PRINCIPLES.md`, P1 to P10). First made for a
  game project's map.
- ClearMap cards that hold other elements (`members: [{id, label, count, thumb}]`): small faces with counts inside the
  card (e.g. a level's monsters), a click picks that element, and picking either side lights the other; instead of a
  link to each.
- ClearMap hidden links (`hidden: true`): data only, listed in the panel, never drawn, laid out or pulling elements into
  a view; and lanes (`lane: "first"` or `"last"`): elements in a column of their own at the edge, in the map's order
  (ELK layer constraints and the column layout alike). First made for a game project's map: levels and monsters in one
  view without a tangle of links.
- ClearMap questions: a map can ask the person things (`questions` next to `entities`), e.g. "we talked about X, it
  never got in: still want it?". A **Questions (n)** button asks them one at a time (keys 1 2 3, arrows, Esc) and an
  element's panel shows its own; answers are kept in `.clearmap/<map>.answers.json` so nothing is asked twice ("later"
  comes back after `ui.questions.snoozeDays`); with an inbox, "yes" becomes an inbox entry (`inbox.answerKind`).
- ClearMap GitHub questions (`github.ask`): open issues nobody touched for N days are asked about; "no" closes the issue
  as not planned, "yes" moves it to `github.fixStatus`.
- ClearMap starter kit `ideas.py`: ideas from the person's Claude Code prompts (and docs, if passed), judged by Claude
  against commits, changelog and the map (done, partly, not, dropped), kept per computer in `.clearmap/ideas/`, with a
  `--prepare`/`--apply` path for a Claude session when the CLI is not signed in; the starter map shows them (filter
  Ideas) and asks about the old ones. First made for a game project's map.
- ClearMap live preview (`ui.live`): an element's interactive web build runs in its panel instead of films, in one
  sandboxed frame (CSP sandbox, CORS only for that origin, no way to the chat's token), with a grip to make it taller and
  full screen; first made by a teammate on a game project's map, here made generic.
- GIF of the 3D view (`docs/graph_3d.gif`).
- Review queue: a small tree of the element's links beside its film (what it comes from, two steps up; what comes from
  it; its issues; what sits next to it), each a button; a two-finger swipe sideways moves through the queue.
- Review queue: each waiting element alone with its film big, A accept, F to fix, arrows, Esc; stale films first;
  `ui.queueKinds`.
- GitHub through `gh`: issues and their Project board columns on the map, linked to elements; "to fix" opens an
  issue on the board, "accepted" closes it; the board moves cards between columns.
- `hooks.review`: a command run after every verdict (e.g. carrying verdicts to a status page).
- ClearMap starter usage: tokens per skill version, i.e. what each commit that changed a skill did to the new tokens of
  one use (old names followed through renames), with a problem when a change makes a use over 25% dearer on 3+ uses.
- ClearMap starter usage across computers: opt in with `.clearmap/perf/`; each computer writes its numbers without any
  prompt text to `.clearmap/perf/<computer>.json`, and the map counts the sessions of every computer.
- Tokens on every element: an entity's optional `usage` (`{prompts, fresh, tokens, last}`) shows as a `◆` chip and a line
  in the panel; the starter kit fills it for folders and docs from the files each prompt read or changed and the element
  selected in the chat.
- Legend in the 3D view: colour of every kind on screen with counts, verdict colours, what balls, lines, arrows, sparks
  and red mean, mouse help; folds with a click and remembers it.
- Linked bugs (kinds in `ui.bugKinds`, default bug and issue) in an element's Problems, clickable.
- Filters take a second step, `then`: kinds shown next to the neighbours `with` added (a monster, its one power and the
  six effects of that power, not only the power); selecting an element lights both steps.

### Fixed

- Everything in English: GitHub issue texts, statuses and fields (`labels`, `assignees`, `updated`, link `about`), the UX
  principles doc.
- Review queue buttons: one primary (Accept, filled), one secondary (To fix, outlined), Back and Next quiet; each shows its
  key; the queue is opaque (the map showed through).
- View mode said nothing about the chat being off: the chat bar now says so, and that notes still go to the inbox;
  `[hidden]` always hides (a styled form stayed on screen).
- The map's gesture hint took the chat hint's text key.

### Changed

- The element's film comes first in its panel, the "Send to Claude" form under it (judge what you see, then write);
  the hint under the map hides on narrow windows and keeps clear of the zoom buttons.
- Trackpad first, as in Figma: two fingers pan, a pinch zooms smoothly around the fingers (Chrome's ctrl-wheel and
  Safari's gesture events), a mouse wheel's notches still zoom in steps; keys + − 0 and the arrows; a hint under the map.
- "Send to Claude: note, prompt, pictures" sits right under an element's head and is always open, the prompt field
  visible (it was a folded "Notes and files" section with the prompt behind a link).

## ClearMap 0.2.0 (2026-12-12)

![Side panel](clear-map/docs/panel.gif)

### Added

- Manager: a verdict on every element (To do, To fix, Tested, Accepted) with a note and history in
  `.clearmap/<map>.reviews.json`; a board with the four columns and "Order Claude" for one item or every "To fix".
- Coloured tags in the cards (verdict, extractor tags, film, problems, links), flows along the selected element's links,
  red pulsing links where a problem is; zoom buttons and a 3D view (3d-force-graph, MIT).
- Chat attachments (clip, drop, paste), per-request, per-skill and per-hook token statistics, `--init` for any project
  with a starter map and `init/INIT_PROMPT.md`, `--full` agent mode.

### Changed

- Side panel rebuilt from UX research ([clear-map/docs/UX_PRINCIPLES.md](clear-map/docs/UX_PRINCIPLES.md)): Element and
  Chat tabs with one scroll area each, a sticky head with the verdict as a segmented control that saves on click,
  collapsible sections, one primary button, the prompt field behind a link.
- elkjs 0.10.2 → 0.12.2 (Dependabot), shipped in `public/vendor/`.
- Performance: the layout is cached per set of elements, so a selection or a verdict redraws cards only.

### Security

- Uploads capped at 12 files a message, verdict notes at 4,000 characters; the starter usage statistics mask keys and
  tokens before an HTML export.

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
