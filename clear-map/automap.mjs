// The automatic map: what ClearMap shows in a repository with no map of its own yet (.clearmap/ empty).
// Read-only and project-neutral: the tracked folders (the files themselves in a small repo), the docs, the Claude Code
// setup (CLAUDE.md, AGENTS.md, skills, agents, commands, hooks) and the import links between folders, read through
// git, so any commit can be read the same way for the comparator. No interpreter needed: Node and git only.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const CODE = { '.js': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.jsx': 'JavaScript', '.ts': 'TypeScript', '.tsx': 'TypeScript',
  '.py': 'Python', '.go': 'Go', '.rs': 'Rust', '.java': 'Java', '.kt': 'Kotlin', '.cs': 'C#', '.cpp': 'C++', '.cc': 'C++', '.c': 'C', '.h': 'C/C++',
  '.hpp': 'C++', '.rb': 'Ruby', '.php': 'PHP', '.swift': 'Swift', '.m': 'Objective-C', '.scala': 'Scala', '.lua': 'Lua', '.sh': 'Shell',
  '.ps1': 'PowerShell', '.sql': 'SQL', '.vue': 'Vue', '.svelte': 'Svelte', '.dart': 'Dart', '.ex': 'Elixir', '.exs': 'Elixir', '.zig': 'Zig',
  '.html': 'HTML', '.css': 'CSS', '.scss': 'SCSS', '.shader': 'Shader', '.hlsl': 'Shader', '.glsl': 'Shader', '.tf': 'Terraform' };
const DOC = new Set(['.md', '.mdx', '.rst', '.txt', '.adoc']);
const MEDIA = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.mp4', '.webm']);
const CONFIG = new Set(['.json', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.xml', '.lock', '.env.example']);
// Folders nobody reads as part of the project.
const SKIP = /(^|\/)(node_modules|vendor|dist|build|out|target|\.git|\.venv|venv|__pycache__|Library|Temp|obj|bin)(\/|$)/;
const SMALL = 80; // a repo with at most this many files shows its files too, not only its folders

function git(repo, args, maxBuffer = 256 * 1024 * 1024) {
  return new Promise((resolve, reject) => execFile('git', args, { cwd: repo, maxBuffer, windowsHide: true },
    (err, out, errOut) => (err && err.code !== 1 ? reject(new Error(`git ${args[0]}: ${errOut || err.message}`)) : resolve(out ?? ''))));
}

const ext = (f) => path.posix.extname(f).toLowerCase();
const kindOf = (f) => {
  const base = path.posix.basename(f);
  if (/^(CLAUDE|AGENTS)\.md$/i.test(base)) return 'instructions';
  if (/(^|\/)\.claude\/skills\/[^/]+\/SKILL\.md$/.test(f)) return 'skill';
  if (/(^|\/)\.claude\/agents\/[^/]+\.md$/.test(f)) return 'agent';
  if (/(^|\/)\.claude\/commands\/.+\.md$/.test(f)) return 'command';
  if (/(^|\/)(test|tests|__tests__|spec)\//i.test(f) || /\.(test|spec)\.[a-z]+$/i.test(base)) return 'test';
  if (CODE[ext(f)]) return 'code';
  if (DOC.has(ext(f))) return 'doc';
  if (MEDIA.has(ext(f))) return 'media';
  if (CONFIG.has(ext(f)) || /^(Dockerfile|Makefile|\.gitignore|\.editorconfig)$/.test(base)) return 'config';
  return 'file';
};

// The frontmatter description of a skill, agent or command: its one line in the map.
function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text ?? '');
  const out = {};
  for (const line of (m?.[1] ?? '').split(/\r?\n/)) {
    const kv = /^(\w[\w-]*):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

// Import lines of the common languages, read with git grep (fast, and the same on a commit as on the working tree).
// POSIX classes only: git grep -E is plain ERE everywhere (no \s or \w).
const IMPORT = '^[[:space:]]*(import[[:space:]].*from[[:space:]]+[\'"]|import[[:space:]]+[\'"]|export[[:space:]].*from[[:space:]]+[\'"]|.*require\\([[:space:]]*[\'"]|from[[:space:]]+[[:alnum:]_.]+[[:space:]]+import[[:space:]]|import[[:space:]]+[[:alnum:]_.]+|#include[[:space:]]+")';
function importTarget(file, line, files, dirs) {
  const dir = path.posix.dirname(file);
  const quoted = /(?:from\s+|import\s+|require\(\s*)['"]([^'"]+)['"]/.exec(line) ?? /#include\s+"([^"]+)"/.exec(line);
  if (quoted) {
    const spec = quoted[1];
    if (!spec.startsWith('.') && !line.includes('#include')) return null; // a package, not a file of this repo
    const target = path.posix.normalize(path.posix.join(dir, spec));
    if (files.has(target)) return target;
    for (const tail of ['.js', '.mjs', '.ts', '.tsx', '.jsx', '/index.js', '/index.ts', '.h', '.hpp']) if (files.has(target + tail)) return target + tail;
    return dirs.has(target) ? target : null;
  }
  // Python: from .a.b import c / from pkg.mod import x / import pkg.mod
  let py = /^\s*from\s+(\.*)([\w.]*)\s+import\s/.exec(line);
  if (!py) { const plain = /^\s*import\s+([\w.]+)/.exec(line); if (plain) py = [plain[0], '', plain[1]]; }
  if (py && file.endsWith('.py')) {
    const [, dots, mod] = py;
    let root = dots ? dir.split('/').slice(0, dots.length > 1 ? -(dots.length - 1) : undefined).join('/') : '';
    if (root === '.') root = '';
    const rel = mod.replace(/\./g, '/');
    for (const base of dots ? [root] : ['', dir]) {
      const target = path.posix.normalize(path.posix.join(base || '.', rel));
      if (files.has(`${target}.py`)) return `${target}.py`;
      if (files.has(`${target}/__init__.py`) || dirs.has(target)) return target;
    }
  }
  return null;
}

export async function automap(repo, rev) {
  const listed = rev ? await git(repo, ['ls-tree', '-r', '--name-only', rev]) : await git(repo, ['ls-files', '-z']);
  const all = (rev ? listed.split('\n') : listed.split('\0')).filter(Boolean);
  const files = all.filter((f) => !SKIP.test(f));
  const small = files.length <= SMALL;
  const read = async (f) => {
    if (!rev) { try { return readFileSync(path.join(repo, f), 'utf8'); } catch { return ''; } }
    return git(repo, ['show', `${rev}:${f}`]).catch(() => '');
  };
  const entities = new Map();
  const relationships = [];
  const problems = [];
  const name = path.basename(repo);

  // A folder shown on the map: top level and one below (two below for the usual containers), or every folder in a small repo.
  const shownDir = (d) => {
    if (d === '.' || SKIP.test(`${d}/`)) return null;
    const parts = d.split('/');
    const depth = small ? 6 : /^(src|lib|packages|apps|services|modules|Assets|app|internal|pkg|cmd)$/.test(parts[0]) ? 3 : 2;
    return parts.slice(0, depth).join('/');
  };
  const dirs = new Set();
  for (const f of files) {
    let d = path.posix.dirname(f);
    while (d !== '.') { dirs.add(d); d = path.posix.dirname(d); }
  }

  const root = { id: 'repo:.', kind: 'repository', label: name, group: 'structure', detail: `${files.length} tracked files`, props: {}, lane: 'first' };
  entities.set(root.id, root);
  const folderOf = new Map(); // file -> the shown folder entity it counts in
  const stats = new Map();
  for (const f of files) {
    const d = shownDir(path.posix.dirname(f));
    const id = d ? `folder:${d}` : 'repo:.';
    folderOf.set(f, id);
    if (d && !entities.has(id)) {
      entities.set(id, { id, kind: 'folder', label: `${path.posix.basename(d)}/`, group: 'structure', path: d, detail: d });
      // Its parent shown folder (or the repo) contains it.
      let up = path.posix.dirname(d);
      while (up !== '.' && shownDir(up) !== up) up = path.posix.dirname(up);
      const parent = up === '.' ? 'repo:.' : `folder:${up}`;
      relationships.push({ from: parent, to: id, kind: 'contains' });
    }
    const s = stats.get(id) ?? stats.set(id, { files: 0, langs: new Map(), kinds: new Map(), media: [], readme: null }).get(id);
    s.files++;
    const k = kindOf(f);
    s.kinds.set(k, (s.kinds.get(k) ?? 0) + 1);
    if (CODE[ext(f)]) s.langs.set(CODE[ext(f)], (s.langs.get(CODE[ext(f)]) ?? 0) + 1);
    if (MEDIA.has(ext(f)) && s.media.length < 6) s.media.push(f);
    if (/^readme\.md$/i.test(path.posix.basename(f)) && path.posix.dirname(f) === (id === 'repo:.' ? '.' : id.slice(7))) s.readme = f;
  }
  // Parents that only hold subfolders still need their entity for the contains links.
  for (const r of relationships) if (!entities.has(r.from)) {
    const d = r.from.slice(7);
    entities.set(r.from, { id: r.from, kind: 'folder', label: `${path.posix.basename(d)}/`, group: 'structure', path: d, detail: d });
  }
  for (const [id, s] of stats) {
    const e = entities.get(id);
    if (id === 'repo:.') { e.props = { 'tracked files': files.length, 'files at the top': s.files }; continue; }
    const langs = [...s.langs].sort((a, b) => b[1] - a[1]).map(([l, n]) => `${l} ${n}`);
    e.detail = [`${s.files} file${s.files === 1 ? '' : 's'}`, langs.slice(0, 2).join(', ')].filter(Boolean).join(' · ');
    e.props = { ...(e.props ?? {}), files: s.files, ...(langs.length ? { languages: langs.join(', ') } : {}),
      ...Object.fromEntries([...s.kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => [`${k} files`, n])), ...(s.readme ? { readme: s.readme } : {}) };
    const pics = s.media.filter((m) => !/\.(mp4|webm)$/i.test(m));
    if (pics.length) e.thumb = pics[0];
    if (s.media.length) e.media = s.media;
  }

  // Files as their own elements: every file in a small repo; in any repo the docs at the top and the Claude Code setup.
  const claudeSetup = (f) => ['instructions', 'skill', 'agent', 'command'].includes(kindOf(f));
  const topDoc = (f) => !f.includes('/') && kindOf(f) === 'doc';
  for (const f of files.filter((x) => small || claudeSetup(x) || topDoc(x))) {
    const k = kindOf(f);
    const group = claudeSetup(f) ? 'claude' : k === 'doc' ? 'docs' : 'structure';
    const e = { id: `file:${f}`, kind: k, label: k === 'skill' ? path.posix.basename(path.posix.dirname(f)) : path.posix.basename(f), group, path: f, detail: f, props: { file: f } };
    if (['skill', 'agent', 'command', 'instructions'].includes(k)) {
      const text = await read(f);
      const fm = frontmatter(text);
      if (fm.name) e.label = fm.name;
      if (fm.description) e.detail = fm.description.slice(0, 140);
      e.props = { file: f, ...(fm.description ? { description: fm.description } : {}), lines: text.split('\n').length, ...(fm.model ? { model: fm.model } : {}), ...(fm.tools ? { tools: fm.tools } : {}) };
      if (k === 'skill' && !fm.description) problems.push({ severity: 'warn', area: 'Claude setup', text: `Skill ${e.label} has no description: Claude cannot tell when to use it`, ids: [e.id] });
      if (k !== 'instructions' && text.split('\n').length > 500) problems.push({ severity: 'info', area: 'Claude setup', text: `${e.label}: ${text.split('\n').length} lines, long to load`, ids: [e.id] });
    }
    if (MEDIA.has(ext(f)) && !/\.(mp4|webm)$/i.test(f)) e.thumb = f;
    if (MEDIA.has(ext(f))) e.media = [f];
    entities.set(e.id, e);
    relationships.push({ from: folderOf.get(f), to: e.id, kind: claudeSetup(f) ? 'sets up' : 'holds', hidden: !small });
  }
  // Hooks of the project's Claude Code settings.
  for (const f of files.filter((x) => /(^|\/)\.claude\/settings(\.local)?\.json$/.test(x))) {
    let cfg = {};
    try { cfg = JSON.parse(await read(f)); } catch { problems.push({ severity: 'warn', area: 'Claude setup', text: `${f} is not valid JSON`, ids: ['repo:.'] }); }
    for (const [event, list] of Object.entries(cfg.hooks ?? {})) {
      const cmds = (list ?? []).flatMap((h) => (h.hooks ?? []).map((x) => x.command).filter(Boolean));
      if (!cmds.length) continue;
      const id = `hook:${event}`;
      entities.set(id, { id, kind: 'hook', label: event, group: 'claude', detail: cmds.join(' · ').slice(0, 140), props: Object.fromEntries(cmds.map((c, i) => [`command ${i + 1}`, c])) });
      relationships.push({ from: `file:${f}`, to: id, kind: 'runs', hidden: true });
      if (!entities.has(`file:${f}`)) entities.set(`file:${f}`, { id: `file:${f}`, kind: 'config', label: path.posix.basename(f), group: 'claude', path: f, detail: f, props: { file: f } });
    }
  }
  if (!files.some((f) => /^(CLAUDE|AGENTS)\.md$/i.test(path.posix.basename(f)))) {
    problems.push({ severity: 'info', area: 'Claude setup', text: 'No CLAUDE.md or AGENTS.md: Claude Code starts with no project instructions (run /init in Claude Code)', ids: ['repo:.'] });
  }
  if (!files.some((f) => /^readme(\.md)?$/i.test(f))) problems.push({ severity: 'info', area: 'Docs', text: 'No README at the top of the repo', ids: ['repo:.'] });

  // Imports between the shown folders (or files, in a small repo), counted.
  const fileSet = new Set(files);
  const out = await git(repo, ['grep', '-I', '-n', '-E', IMPORT, ...(rev ? [rev] : []), '--', ...Object.keys(CODE).map((x) => `*${x}`)]).catch(() => '');
  const counts = new Map();
  const unit = (f) => (small && entities.has(`file:${f}`) ? `file:${f}` : folderOf.get(f) ?? (dirs.has(f) ? `folder:${shownDir(f)}` : null));
  for (const raw of out.split('\n')) {
    const line = rev && raw.startsWith(`${rev}:`) ? raw.slice(rev.length + 1) : raw;
    const m = /^(.+?):(\d+):(.*)$/.exec(line);
    if (!m || !fileSet.has(m[1])) continue;
    const target = importTarget(m[1], m[3], fileSet, dirs);
    if (!target) continue;
    const a = unit(m[1]), b = unit(target);
    if (!a || !b || a === b || !entities.has(a) || !entities.has(b)) continue;
    const key = `${a}\t${b}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [key, n] of counts) {
    const [from, to] = key.split('\t');
    relationships.push({ from, to, kind: 'imports', label: n > 1 ? `${n}×` : '' });
  }
  return { entities: [...entities.values()], relationships, problems, questions: [] };
}

// The map definition ClearMap uses when the repository has none: filters for the groups above.
export function autoDefinition(repo) {
  return {
    id: 'auto', auto: true,
    title: 'Automatic map (no .clearmap/ yet)',
    ui: {
      lang: 'en',
      filters: [
        { id: 'structure', label: 'Folders and imports', groups: ['structure'], with: [] },
        { id: 'claude', label: 'Claude setup', groups: ['claude'], with: ['repository'] },
        { id: 'docs', label: 'Docs', groups: ['docs'], with: ['repository'] },
        { id: 'all', label: 'Everything', groups: ['structure', 'claude', 'docs'], with: [] },
      ],
      defaultFilter: 'structure',
      kindColors: { repository: '#E8C14A', folder: '#6d9bff', code: '#5EC2E8', test: '#7FD1A4', doc: '#C9B48A', instructions: '#EC5A31',
        skill: '#2FAD6B', agent: '#3f78ff', command: '#F2A7C3', hook: '#D9A26B', config: '#9a968c', media: '#b9ccff', file: '#6d6a62' },
      examples: {
        '*': ['What is this project, in five sentences?', 'Which folders have no tests?', 'Build the real map of this project: read .clearmap/INIT_PROMPT.md'],
        folder: ['What does {label} do, and who uses it?', 'What would you clean up in {label}?'],
        skill: ['When does Claude use the skill {label}? Is its description clear?'],
      },
    },
    agent: [],
    repo,
  };
}
