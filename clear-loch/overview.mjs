import headless from '@xterm/headless';
import { localFolder } from './projects.mjs';
import { readDecision, sampleActivity, workStatus } from './public/flow.js';

const noMatch = () => ({ matched: false, rooms: [] });
const live = (m) => m.state === 'running' || m.state === 'waiting';
const statuses = new Set([
  'working',
  'waiting',
  'review',
  'question',
  'done',
  'local',
  'blocked',
  'quota',
  'draft',
  'quiet',
  'running',
  'failed',
  'exited',
  'archived',
  'external',
  'offline',
]);

function findProject(repo, projects) {
  // Projects.add stores localFolder's canonical path. Never match by title,
  // common ancestor or a project id provided by the caller.
  try {
    const folder = localFolder(repo);
    const matches = projects.filter((p) => p.path === folder);
    if (matches.length === 1) return matches[0];
  } catch {
    // Missing, relative and non-local paths all look like an unknown project.
  }
}

function selected(project, rooms, summarize = (r) => r) {
  const active = [],
    ended = [];
  for (const r of rooms) {
    if (r.project !== project.id || r.external || typeof r.id !== 'string' || !/^[a-f0-9]{8}$/.test(r.id))
      continue;
    const room = summarize(r);
    const members = room.members.filter(
      (m) => typeof m.id === 'string' && /^(?:codex|claude|gemini|copilot)[2-8]?$/.test(m.id),
    );
    if (!members.length) continue;
    const updated = [room.updated, room.created].find((t) => Number.isSafeInteger(t) && t > 0) || 0;
    (members.some(live) ? active : ended).push({ id: room.id, updated, members, last: room.last });
  }
  const newest = (a, b) => b.updated - a.updated;
  return [...active.sort(newest), ...ended.sort(newest).slice(0, 3)];
}

function projectStatus(rooms, now) {
  return {
    matched: true,
    rooms: rooms.map((room) => ({
      id: room.id,
      updated: room.updated,
      members: room.members.map((m) => {
        const status = workStatus(m, room, now);
        return { id: m.id, status: statuses.has(status) ? status : 'offline' };
      }),
    })),
  };
}

export function overview(repo, projects, rooms, summarize) {
  const project = findProject(repo, projects);
  return project ? projectStatus(selected(project, rooms, summarize), Date.now()) : noMatch();
}

// A pre-upgrade owner has no activity samples. Supply only two read functions.
// The headless replicas have no onData handler, so even terminal control
// sequences that query the cursor can never trigger a reply to the owner.
export function legacyOverview(listRooms, readScreen, now = Date.now) {
  const clients = new Map();
  let closed = false;
  function dispose(client) {
    clearTimeout(client.expiry);
    for (const screen of client.screens.values()) screen.term.dispose();
    client.screens.clear();
    clients.delete(client.id);
  }
  async function inspect(screens, room, m) {
    const key = room + '/' + m.id;
    let screen = screens.get(key);
    try {
      const snap = await readScreen({ room, agent: m.id, after: screen?.seq ?? -1 });
      if (!live(snap)) {
        screen?.term.dispose();
        screens.delete(key);
        return { id: m.id, state: snap.state };
      }
      const { cols, rows, data, seq } = snap;
      if (
        !Number.isInteger(cols) ||
        cols < 2 ||
        cols > 500 ||
        !Number.isInteger(rows) ||
        rows < 2 ||
        rows > 200 ||
        !Number.isSafeInteger(seq) ||
        seq < 0 ||
        typeof data !== 'string'
      )
        throw Error();
      if (!screen || snap.reset) {
        screen?.term.dispose();
        screen = { term: new headless.Terminal({ cols, rows, allowProposedApi: true, scrollback: 0 }) };
        screens.set(key, screen);
      }
      const { term } = screen;
      if (cols !== term.cols || rows !== term.rows) term.resize(cols, rows);
      if (data) await new Promise((resolve) => term.write(data, resolve));
      screen.seq = seq;
      const decision = readDecision(term);
      if (data || !screen.sample) screen.sample = sampleActivity(term, screen.sample, decision, now());
      return {
        id: m.id,
        state: decision ? 'waiting' : 'running',
        activity: decision ? null : screen.sample.activity,
      };
    } catch {
      screen?.term.dispose();
      screens.delete(key);
      return { id: m.id, state: 'offline' };
    }
  }
  async function refresh(client) {
    const rooms = selected(client, await listRooms());
    const keys = new Set();
    await Promise.all(
      rooms.map(async (room) => {
        room.members = await Promise.all(
          room.members.map((m) => {
            if (!live(m)) return m;
            keys.add(room.id + '/' + m.id);
            return inspect(client.screens, room.id, m);
          }),
        );
      }),
    );
    for (const [key, screen] of client.screens) {
      if (keys.has(key)) continue;
      screen.term.dispose();
      client.screens.delete(key);
    }
    client.result = projectStatus(rooms, now());
    client.until = now() + 1200;
    return client.result;
  }
  return {
    async get(repo, projects) {
      const p = findProject(repo, projects);
      if (!p || closed) return noMatch();
      const client = clients.get(p.id) || { id: p.id, screens: new Map() };
      clients.set(p.id, client);
      if (client.until > now()) return client.result;
      clearTimeout(client.expiry);
      // One cursor per terminal, shared by simultaneous ClearMap viewers.
      client.pending ??= refresh(client).finally(() => {
        client.pending = null;
        if (closed) dispose(client);
        else client.expiry = setTimeout(() => dispose(client), 60000).unref();
      });
      return client.pending;
    },
    close() {
      closed = true;
      for (const client of clients.values()) if (!client.pending) dispose(client);
    },
  };
}
