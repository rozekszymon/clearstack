# Build the ClearMap map of this project

You are the project's own Claude Code, running inside ClearMap. Build the map of THIS repository: one graph of
the things the project is made of and how they connect, so its owner can work from the map (see an element, its data,
pictures and links, drop notes and prompts on it, and ask you to change it). Replace the starter
(`.clearmap/project.json`, `.clearmap/project_map.py`) when you are done.

## 1. Find what the project is made of (read only, about 15 minutes)

- Read the README, CLAUDE.md or AGENTS.md, the docs index and the folder layout. Ask yourself: what would the owner
  call the parts of this project? A game has units, powers, buildings, levels; a web app has pages, endpoints, tables,
  jobs; infrastructure has resources, environments, pipelines; a library has modules, public API, examples.
- Find where each kind of thing is DEFINED as data (asset files, JSON/YAML, SQL migrations, routes, Terraform,
  config) rather than guessed from prose. Data is the source of truth; code and docs are secondary.
- Find the links between them: references, ids, guids, imports, "uses", "spawns", "calls", "depends on".
- Find the media and docs that belong to each element: screenshots, GIFs, films, design docs, specs, prompts.
- Find what the team tracks: bugs, tasks, TODO lists, review verdicts, Claude skills and hooks (`.claude/`).
- Write your findings as a short plan in the chat (kinds, where each comes from, links, filters) before writing code.

## 2. Write the extractor

- Put it in `.clearmap/<name>_map.py` (or any language) plus a package `.clearmap/<name>/` with one module per area.
  Reuse `.clearmap/clearmap_kit` (`Source` reads the working tree or any commit through git; `Map` builds the document).
- It is READ-ONLY: it never writes into the repo. It must run from the repo root in a few seconds.
- It must support `--rev <sha>`: read every file through `Source(root, rev)`, so the commit comparator works. Things
  that exist only on the local disk (gitignored media, transcripts) are read only in working-tree mode.
- Output (printed as JSON): `entities` (`id`, `kind`, `label`, `group`, `detail`, `props`, `thumb`, `media`),
  `relationships` (`from`, `to`, `kind`, `label`), `problems` (`severity` error/warn/info, `area`, `text`, `ids`).
- Ids are stable and readable: `kind:name` from the data's own id or file name, never a running number.
- `props` hold the facts the owner cares about, in the owner's language and words (costs, stats, status, owner,
  the file it lives in). Keep them short; long text goes to a `tekst`/`text` prop cut at about 2,500 characters.
- `thumb` and `media` are repo paths of PNG/JPG/GIF/MP4. Prefer a film or GIF first. An element that has no picture of
  its own may borrow its parent's (a spell borrows its effect's film, an upgrade its building's picture).
- Links: one `kind` per meaning, written as a verb the owner would say ("uses", "spawns", "counters", "documents").
  Only link what the data really says; name-matching is allowed for docs and bugs, and then say so in the prop.
- Problems are checks, not opinions: a reference to something that does not exist, an element with no picture or doc,
  a value outside the agreed range, a duplicate id, a skill file that is too long. Each names the ids it is about.

## 3. Write the map definition `.clearmap/<name>.json`

- `title`, `command`, `revCommand`.
- `ui.lang` (the owner's language), `ui.filters`: one tab per area the owner works on (`groups` it shows, `with`:
  kinds of neighbours shown next to it), `defaultFilter`, `kindColors` in the project's brand colours, and 2-4
  `examples` of requests the owner would really make from the map.
- `agent`: the repo's rules for changes made from the map (where data lives, its file format, what must never be
  touched, who owns what, which language to answer in).
- `inbox` (optional): where notes and files dropped on an element are saved.

## 4. Check it like the owner would

- Run the extractor; it must print valid JSON with no dangling links. Run it with `--rev HEAD~5` too.
- Count per kind and compare with the data: every unit, page, resource... that exists must be on the map (1 to 1).
- Open the map, go through every tab: is each element readable, does it have its picture, do the links make sense?
  Fix what is missing before saying it is done.
- Export a static page for people without the server: `node <clear-map>/server.mjs --repo . --export docs/map.html`.

## 5. Keep it alive

- When the project gains a new kind of thing, add it to the extractor in the same change.
- Add a short README section on how to open the map, and commit `.clearmap/` with the project.
- Optional, for teams that run Claude Code: add tokens per request, per skill and per hook from the local
  transcripts (`~/.claude/projects/<repo path>/*.jsonl`, each assistant message has `usage`; hook runs are
  `attachment` lines with `durationMs`), with a cache so the map stays fast.
