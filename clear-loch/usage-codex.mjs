import { lstat, open, readdir, realpath, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// All paths come from the server environment and room metadata. No transcript
// text is returned, printed or cached. Never fall back to a "most recent" chat.
const cache = new Map();
const discoveryMs = 180000;
const pad = (n) => String(n).padStart(2, '0');

async function localFile(file) {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.nlink !== 1 || (await realpath(file)) !== file) return null;
  return stat;
}

async function createdAt(room, agent) {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share');
  const index = path.join(local, 'ClearStack', 'LOCH', 'projects.json');
  const stat = await localFile(index);
  if (!stat || stat.size > 32 * 1024 * 1024) return null;
  const entry = JSON.parse(await readFile(index, 'utf8')).rooms.find((r) => r.id === room);
  return !entry?.external && entry?.team?.some((m) => m.id === agent) ? entry.created : null;
}

async function candidates(root, started) {
  const days = new Set(
    [started - 5000, Math.min(Date.now(), started + discoveryMs)].map((time) => {
      const d = new Date(time);
      return path.join(root, String(d.getFullYear()), pad(d.getMonth() + 1), pad(d.getDate()));
    }),
  );
  const matches = [];
  for (const dir of days) {
    if ((await realpath(dir).catch(() => null)) !== dir) continue;
    for (const name of await readdir(dir)) {
      const m = /^rollout-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-[a-f0-9-]+\.jsonl$/i.exec(name);
      if (!m) continue;
      const time = Date.parse(m[1] + 'T' + m[2] + ':' + m[3] + ':' + m[4]);
      if (time >= started - 5000 && time <= started + discoveryMs) {
        matches.push({ file: path.join(dir, name), time });
      }
    }
  }
  return matches.sort((a, b) => b.time - a.time);
}

async function chunk(file, position, size) {
  const handle = await open(file, 'r');
  try {
    const data = Buffer.alloc(size);
    const { bytesRead } = await handle.read(data, 0, size, position);
    return data.toString('utf8', 0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function belongs(file, room, agent) {
  const stat = await localFile(file);
  if (!stat) return false;
  const head = await chunk(file, 0, Math.min(stat.size, 512 * 1024));
  const [first, ...lines] = head.split('\n');
  const meta = JSON.parse(first);
  if (meta.type !== 'session_meta' || meta.payload?.source !== 'cli' || meta.payload.forked_from_id)
    return false;
  for (const line of lines) {
    if (!line.includes('"user"') && !line.includes('"user_message"')) continue;
    const { type, payload: p } = JSON.parse(line);
    let text;
    if (type === 'response_item' && p.type === 'message' && p.role === 'user') {
      text = p.content
        .filter((c) => c.type === 'input_text')
        .map((c) => c.text)
        .join('\n');
      if (/^(?:# AGENTS\.md instructions|<environment_context>)/.test(text)) continue;
    } else if (type === 'event_msg' && p.type === 'user_message') text = p.message;
    else continue;
    const pl = text.startsWith('Pracujesz w ClearLOCH.');
    if (!pl && !text.startsWith('Work in ClearLOCH.')) return false;
    const prefix = 'LOCH duo.' + room + (pl ? '. Twój identyfikator to ' : '. Your agent ID is ') + agent;
    const header = text.split(/\r?\n/).find((s) => s.startsWith('LOCH duo.'));
    return header === prefix + '.' || header === prefix + '_' + room + '.';
  }
  return false;
}

async function latest(state, room, agent, home) {
  if (!state.file) {
    state.started ??= await createdAt(room, agent);
    if (!Number.isSafeInteger(state.started) || state.started <= 0) return null;
    const root = path.join(home, 'sessions');
    for (const { file } of await candidates(root, state.started)) {
      if (!(await belongs(file, room, agent).catch(() => false))) continue;
      state.file = file;
      state.inode = (await localFile(file)).ino;
      break;
    }
    if (!state.file) return null;
  }
  const stat = await localFile(state.file);
  if (!stat || stat.ino !== state.inode || stat.size < state.size) {
    state.file = state.value = state.size = null;
    return null;
  }
  if (stat.size === state.size && stat.mtimeMs === state.modified) return state.value;
  // Only inspect bounded tail data on changes. A partial last line can be retried on the next append.
  const offset = Math.max(0, stat.size - 256 * 1024);
  const tail = await chunk(state.file, offset, stat.size - offset);
  state.size = stat.size;
  state.modified = stat.mtimeMs;
  for (const line of tail.split('\n').reverse()) {
    if (!line.includes('"token_count"')) continue;
    let item;
    try {
      item = JSON.parse(line);
    } catch {
      continue;
    }
    if (item.type !== 'event_msg' || item.payload?.type !== 'token_count') continue;
    const info = item.payload.info;
    const tokens = info?.total_token_usage?.total_tokens;
    if (!Number.isSafeInteger(tokens) || tokens < 0) continue;
    // The last model call approximates context occupancy at that moment. Cached
    // inputs and reasoning are already included. The cumulative total is unrelated.
    const contextUsed = info.last_token_usage?.total_tokens;
    const contextLimit = info.model_context_window;
    if (
      Number.isSafeInteger(contextLimit) &&
      contextLimit > 0 &&
      Number.isSafeInteger(contextUsed) &&
      contextUsed >= 0 &&
      contextUsed <= contextLimit
    ) {
      return {
        tokens,
        kind: 'total',
        contextUsed,
        contextLimit,
        remaining: Math.round(100 * (1 - contextUsed / contextLimit)),
        estimated: true,
      };
    }
    return { tokens, kind: 'total', remaining: null };
  }
  return state.value;
}

export async function codexUsage(room, agent, startedAtMs, cwd, account) {
  if (
    typeof room !== 'string' ||
    !/^[a-f0-9]{8}$/.test(room) ||
    typeof agent !== 'string' ||
    !/^codex[2-8]?$/.test(agent) ||
    (startedAtMs !== undefined && !Number.isSafeInteger(startedAtMs))
  )
    return null;
  const home = account || process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const key = [home, process.env.LOCALAPPDATA, room, agent, startedAtMs].join('|');
  let state = cache.get(key);
  if (!state) {
    state = { started: startedAtMs, value: null, next: 0 };
    if (cache.size >= 64) cache.delete(cache.keys().next().value);
    cache.set(key, state);
  }
  if (state.pending) return state.pending;
  if (state.next > Date.now()) return state.value;
  state.pending = latest(state, room, agent, home)
    .catch(() => null)
    .then((value) => {
      state.value = value;
      state.next = Date.now() + (state.file ? 1500 : 8000);
      state.pending = null;
      return value;
    });
  return state.pending;
}
