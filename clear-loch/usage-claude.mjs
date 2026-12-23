import { open, readdir, realpath, lstat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

// https://code.claude.com/docs/en/statusline#context-window-fields
// The most recent input measures context. Totals include prior cache reads.
const records = new Map();
const maxChunk = 8 * 1024 * 1024;
const limitFor = (model) => (/^claude-(?:(?:opus|haiku|sonnet)-5-5|fable-5-2)$/.test(model) ? 1000000 : null);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.jsonl$/i;
async function local(pathname) {
  const stat = await lstat(pathname);
  return stat.isFile() && stat.nlink === 1 && (await realpath(pathname)) === pathname ? stat : null;
}
async function readPart(file, from, bytes) {
  const f = await open(file, 'r');
  try {
    const data = Buffer.alloc(bytes);
    const { bytesRead } = await f.read(data, 0, bytes, from);
    return data.subarray(0, bytesRead);
  } finally {
    await f.close();
  }
}
function matchStart(head, room, agent) {
  const key = agent === 'claude' ? 'fable' : agent;
  for (const line of head.split('\n')) {
    if (!line.includes('"user"')) continue;
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      continue;
    }
    if (m.type !== 'user' || m.message?.role !== 'user') continue;
    const body = m.message.content;
    if (
      m.isSidechain ||
      typeof body !== 'string' ||
      !/^(Pracujesz w ClearLOCH\.|Work in ClearLOCH\.)/.test(body)
    )
      return false;
    const header = body.split(/\r?\n/).find((s) => s.startsWith('LOCH duo.'));
    return ['Twój identyfikator to ', 'Your agent ID is '].some(
      (t) =>
        header === 'LOCH duo.' + room + '. ' + t + key + '_' + room + '.' ||
        header === 'LOCH duo.' + room + '. ' + t + agent + '.',
    );
  }
  return false;
}
async function locate(dir, room, agent, start) {
  if ((await realpath(dir)) !== dir) return null;
  const paths = [];
  for (const name of await readdir(dir)) {
    if (!uuid.test(name)) continue;
    const file = path.join(dir, name);
    const stat = await local(file).catch(() => null);
    if (!stat || stat.birthtimeMs < start - 2500 || stat.birthtimeMs > start + 180000) continue;
    paths.push({ file, stat });
  }
  for (const { file, stat } of paths.sort((a, b) => a.stat.birthtimeMs - b.stat.birthtimeMs)) {
    const head = await readPart(file, 0, Math.min(stat.size, 512 * 1024));
    if (matchStart(head.toString('utf8'), room, agent)) return { file, inode: stat.ino };
  }
}
async function collect(s, dir, room, agent, start) {
  s.source ??= await locate(dir, room, agent, start);
  if (!s.source) return null;
  const stat = await local(s.source.file);
  if (!stat || stat.ino !== s.source.inode || s.offset > stat.size) {
    records.delete(s.key);
    return null;
  }
  while (s.offset < stat.size) {
    const data = await readPart(s.source.file, s.offset, Math.min(stat.size - s.offset, maxChunk));
    const newline = data.lastIndexOf(10);
    if (newline < 0) return data.length === maxChunk ? null : s.value;
    s.offset += newline + 1;
    for (const line of data.subarray(0, newline).toString('utf8').split('\n')) {
      if (!line.includes('"usage"') && !line.includes('compact_boundary')) continue;
      let row;
      try {
        row = JSON.parse(line);
      } catch {
        continue;
      }
      if (row.subtype === 'compact_boundary') {
        s.contextUsed = null;
        continue;
      }
      const m = row.message,
        u = m?.usage;
      if (row.type !== 'assistant' || row.isSidechain || !m?.id || !u || m.model === '<synthetic>') continue;
      const values = [
        u.input_tokens,
        u.cache_creation_input_tokens ?? 0,
        u.cache_read_input_tokens ?? 0,
        u.output_tokens,
      ];
      if (!values.every((n) => Number.isSafeInteger(n) && n >= 0)) continue;
      const total = values.reduce((a, b) => a + b, 0);
      if (!total) continue;
      const prev = s.totals.get(m.id) || 0;
      s.tokens += Math.max(0, total - prev);
      s.totals.set(m.id, Math.max(total, prev));
      s.contextUsed = total - u.output_tokens;
      s.limit = limitFor(m.model);
    }
  }
  if (!s.tokens || !Number.isSafeInteger(s.tokens)) return null;
  const { tokens, contextUsed, limit: contextLimit } = s;
  const remaining =
    contextLimit && contextUsed > 0 && contextUsed <= contextLimit
      ? Math.round(100 * (1 - contextUsed / contextLimit))
      : null;
  return { tokens, kind: 'total', contextUsed, contextLimit, remaining, estimated: true };
}
export async function claudeUsage(room, agent, start, cwd, account) {
  if (
    !/^[a-f0-9]{8}$/.test(room) ||
    !/^claude[2-8]?$/.test(agent) ||
    !Number.isSafeInteger(start) ||
    !cwd ||
    !path.isAbsolute(cwd)
  )
    return null;
  const dir = path.join(
    account || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
    'projects',
    cwd.replace(/[^a-zA-Z0-9]/g, '-'),
  );
  const key = [dir, room, agent, start].join('|');
  let state = records.get(key);
  if (!state) {
    state = { key, offset: 0, totals: new Map(), tokens: 0, next: 0 };
    if (records.size >= 48) records.delete(records.keys().next().value);
    records.set(key, state);
  }
  if (state.pending) return state.pending;
  if (state.next > Date.now()) return state.value;
  state.pending = collect(state, dir, room, agent, start)
    .catch(() => null)
    .then((result) => {
      state.next = Date.now() + (state.source ? 2000 : 10000);
      state.pending = null;
      return (state.value = result);
    });
  return state.pending;
}
