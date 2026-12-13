// Activity: where work is happening on the map. Two sources, both local and read-only:
// - git: the files each commit of the last days changed (all local branches and remotes, so other worktrees count);
// - Claude Code: the transcripts of this repository's sessions (every worktree of it) in ~/.claude/projects, read for
//   the files each session edited and, less strongly, read; a session that wrote in the last minutes is "live".
// The files are then matched to the map's elements by the paths an element names (path, files, thumb, media, and the
// path-like values of its props). A file named by very many elements (a shared list, a shared picture) is left out:
// it would light up the whole map.
import { execFile } from 'node:child_process';
import { existsSync, openSync, readSync, closeSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const LIVE_MS = 10 * 60e3;
const SHARED = 12; // a file named by more elements than this is not a sign of work on any one of them
const MAX_BYTES = 24 * 1024 * 1024; // a longer transcript is read from its end

const sh = (cwd, args) => new Promise((resolve) => execFile('git', args, { cwd, maxBuffer: 128 * 1024 * 1024, windowsHide: true }, (err, out) => resolve(err ? '' : out)));

// Claude Code keeps a project's transcripts in ~/.claude/projects/<its folder with every non-alphanumeric as "-">.
const projectDir = (dir) => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(homedir(), '.claude'), 'projects', dir.replace(/[^a-zA-Z0-9]/g, '-'));

// One transcript, cached by size and time: the next poll reads only what changed.
const cache = new Map();
function readTranscript(file, roots) {
  const st = statSync(file);
  const hit = cache.get(file);
  if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) return hit.value;
  const start = Math.max(0, st.size - MAX_BYTES);
  const buf = Buffer.alloc(st.size - start);
  const fd = openSync(file, 'r');
  try { readSync(fd, buf, 0, buf.length, start); } finally { closeSync(fd); }
  const s = { id: path.basename(file, '.jsonl'), title: '', first: '', last: null, branch: '', cwd: '', edits: new Map(), reads: new Map(), prompts: 0 };
  const rel = (p) => {
    if (typeof p !== 'string' || !path.isAbsolute(p)) return null;
    for (const r of roots) if (p.startsWith(r + path.sep)) return p.slice(r.length + 1).split(path.sep).join('/');
    return null;
  };
  for (const line of buf.toString('utf8').split('\n')) {
    // Most lines are not needed: a cheap look before parsing.
    if (!line.includes('"tool_use"') && !line.includes('-title"') && !line.includes('"agent-name"') && !line.includes('"type":"user"')) continue;
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    if (d.type === 'custom-title' && d.customTitle) s.title = d.customTitle;
    else if (d.type === 'agent-name' && d.agentName && !s.title) s.title = d.agentName;
    else if (d.type === 'user' && !d.isSidechain) {
      const c = d.message?.content;
      const text = typeof c === 'string' ? c : Array.isArray(c) ? c.find((b) => b.type === 'text')?.text : '';
      if (text && !text.startsWith('<') && !d.isMeta) { s.prompts++; if (!s.first) s.first = text.trim().split('\n')[0].slice(0, 120); }
    } else if (d.type === 'assistant') {
      if (d.timestamp) s.last = d.timestamp;
      if (d.gitBranch) s.branch = d.gitBranch;
      if (d.cwd) s.cwd = d.cwd;
      for (const b of d.message?.content ?? []) {
        if (b.type !== 'tool_use') continue;
        const f = rel(b.input?.file_path ?? b.input?.notebook_path);
        if (!f) continue;
        const into = EDIT_TOOLS.has(b.name) ? s.edits : b.name === 'Read' ? s.reads : null;
        into?.set(f, d.timestamp ?? s.last);
      }
    }
  }
  const value = { ...s, title: s.title || s.first || s.id.slice(0, 8) };
  cache.set(file, { size: st.size, mtimeMs: st.mtimeMs, value });
  return value;
}

// The paths an element names: exact files, and folders (everything under them).
function namedPaths(e, tracked, dirs) {
  const out = new Set();
  // strict: the value is a path as a whole (path, files, thumb, media). Loose (props, prose): only tokens with a "/" in
  // them, and folders only two levels down or deeper, so "CLAUDE.md" in a sentence or "docs/" lights nothing.
  const consider = (v, strict) => {
    if (typeof v !== 'string' || v.length > 600) return;
    for (let t of strict ? [v] : v.split(/[,;\s()„”"'`]+/)) {
      t = t.replace(/^\.\//, '').replace(/[#?].*$/, '').replace(/:\d+$/, '').replace(/\/$/, '');
      if (!strict && !t.includes('/')) continue;
      if (tracked.has(t) || (dirs.has(t) && (strict || t.split('/').length > 2))) out.add(t);
    }
  };
  [e.path, ...(e.files ?? []), e.thumb, ...(e.media ?? [])].forEach((v) => consider(v, true));
  for (const v of Object.values(e.props ?? {})) consider(typeof v === 'string' ? v : '', false);
  const tail = e.id.slice(e.id.indexOf(':') + 1);
  if (tail.includes('/')) consider(tail, true);
  return out;
}

export async function activity({ repo, mainTree, entities, days = 7, hours = 24 }) {
  const roots = (await sh(repo, ['worktree', 'list', '--porcelain'])).split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9));
  if (!roots.includes(repo)) roots.push(repo);
  if (mainTree && !roots.includes(mainTree)) roots.push(mainTree);
  roots.sort((a, b) => b.length - a.length); // the deepest root first: a worktree inside the main tree wins

  const trackedList = (await sh(repo, ['ls-files', '-z'])).split('\0').filter(Boolean);
  const tracked = new Set(trackedList);
  const dirs = new Set();
  for (const f of trackedList) { let d = path.posix.dirname(f); while (d !== '.' && !dirs.has(d)) { dirs.add(d); d = path.posix.dirname(d); } }

  // Element <- path, without the paths too many elements share.
  const byPath = new Map();
  for (const e of entities) for (const p of namedPaths(e, tracked, dirs)) (byPath.get(p) ?? byPath.set(p, []).get(p)).push(e.id);
  for (const [p, ids] of byPath) if (ids.length > SHARED) byPath.delete(p);
  const owners = (file) => {
    const hit = new Set(byPath.get(file) ?? []);
    for (let d = path.posix.dirname(file); d !== '.'; d = path.posix.dirname(d)) for (const id of byPath.get(d) ?? []) hit.add(id);
    return hit;
  };

  const per = new Map(); // id -> { commits, lastCommit, subjects, sessions:Set, live }
  const slot = (id) => per.get(id) ?? per.set(id, { commits: 0, last: null, subjects: [], sessions: new Set(), edited: 0, live: false }).get(id);

  // Commits of the last days on every local branch and remote.
  const log = await sh(repo, ['log', '--branches', '--remotes', `--since=${days}.days`, '--no-merges', '--name-only', '--format=%x1e%h%x09%cI%x09%an%x09%s']);
  const commits = [];
  for (const block of log.split('\x1e').filter((b) => b.trim())) {
    const [head, ...files] = block.split('\n').filter(Boolean);
    const [sha, at, author, subject] = head.split('\t');
    const ids = new Set(files.flatMap((f) => [...owners(f)]));
    commits.push({ sha, at, author, subject, files: files.length, ids: [...ids] });
    for (const id of ids) {
      const s = slot(id);
      s.commits++;
      if (!s.last || at > s.last) s.last = at;
      if (s.subjects.length < 5) s.subjects.push({ sha, at, subject });
    }
  }

  // Claude Code sessions of the last hours, in every worktree of this repo.
  const since = Date.now() - hours * 3600e3;
  const sessions = [];
  for (const root of roots) {
    const dir = projectDir(root);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.jsonl'))) {
      const file = path.join(dir, name);
      if (statSync(file).mtimeMs < since) continue;
      let s;
      try { s = readTranscript(file, roots); } catch { continue; }
      if (!s.edits.size && !s.reads.size) continue;
      const live = !!s.last && Date.now() - Date.parse(s.last) < LIVE_MS;
      const ids = new Set(), readIds = new Set();
      for (const f of s.edits.keys()) for (const id of owners(f)) ids.add(id);
      for (const f of s.reads.keys()) for (const id of owners(f)) if (!ids.has(id)) readIds.add(id);
      sessions.push({ id: s.id, title: s.title, first: s.first, last: s.last, live, branch: s.branch, worktree: path.basename(s.cwd || root), cwd: s.cwd || root,
        edits: [...s.edits.keys()].slice(-40), editCount: s.edits.size, readCount: s.reads.size, ids: [...ids], readIds: [...readIds].slice(0, 200) });
      for (const id of ids) { const x = slot(id); x.sessions.add(s.id); x.edited++; if (live) x.live = true; }
    }
  }
  sessions.sort((a, b) => (b.last ?? '').localeCompare(a.last ?? ''));
  const byEntity = {};
  for (const [id, x] of per) byEntity[id] = { commits: x.commits, last: x.last, subjects: x.subjects, live: x.live, sessions: [...x.sessions] };
  return { at: new Date().toISOString(), days, hours, sessions, commits: commits.slice(0, 60), byEntity };
}
