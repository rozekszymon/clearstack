import { isAbsolute } from 'node:path';

const statuses = new Set([
  'working', 'waiting', 'review', 'question', 'done', 'local', 'blocked', 'quota', 'draft',
  'quiet', 'running', 'failed', 'exited', 'archived', 'external', 'offline',
]);

// Neither the repository nor the remote host can be supplied by a map request.
export function lochAllowed(req, viaLan, isStatic) {
  return !viaLan && !isStatic && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress);
}

function projectOverview(data, port) {
  if (typeof data?.matched !== 'boolean' || !Array.isArray(data.rooms)) throw new Error('Invalid LOCH response');
  const rooms = [];
  if (data.matched) for (const room of data.rooms) {
    if (typeof room?.id !== 'string' || !/^[a-f0-9]{8}$/.test(room.id) || !Array.isArray(room.members)) continue;
    if (!Number.isSafeInteger(room.updated) || room.updated < 0 || room.updated > 8640000000000000) continue;
    const members = [];
    for (const member of room.members) {
      if (typeof member?.id !== 'string' || !/^(?:codex|claude|gemini|copilot)[2-8]?$/.test(member.id)) continue;
      if (statuses.has(member.status)) members.push({ id: member.id, status: member.status });
    }
    rooms.push({ id: room.id, updated: room.updated, members });
  }
  return { available: true, matched: data.matched, port, rooms };
}

async function overviewAt(port, repo, request) {
  const origin = 'http://127.0.0.1:' + port;
  const signal = AbortSignal.timeout(1500); // One deadline for the entire handshake.
  async function read(route, options) {
    const res = await request(origin + route, { ...options, signal, redirect: 'error' });
    if (!res.ok || res.redirected) throw new Error('LOCH unavailable');
    return res;
  }
  const health = await (await read('/health')).json();
  if (health?.app !== 'clear-loch' || health.testing !== false) throw new Error('Unexpected local service');
  const html = await (await read('/')).text();
  const token = /<meta\s+name="session"\s+content="([a-f0-9]{64})"\s*\/?>/.exec(html)?.[1];
  if (!token) throw new Error('Missing LOCH session');
  const response = await read('/api/overview', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Loch-Token': token },
    body: JSON.stringify({ repo }),
  });
  return projectOverview(await response.json(), port);
}

// Cache the projection only. Never return credentials, terminal contents or
// errors from either port. Prefer the bridge when the original server is older.
export function createLochStatus(repo, { request = fetch, now = Date.now } = {}) {
  if (!isAbsolute(repo)) throw new Error('An absolute repository path is required');
  let latest, expires = 0, pending;
  async function refresh() {
    for (const port of [4802, 4801]) {
      try {
        return await overviewAt(port, repo, request);
      } catch {
        // A missing service or an older dashboard is normal.
      }
    }
    return { available: false, rooms: [] };
  }
  return function status() {
    if (latest && now() < expires) return Promise.resolve(latest);
    pending ??= refresh().then((value) => {
      latest = value;
      expires = now() + 4000;
      return value;
    }).finally(() => { pending = null; });
    return pending;
  };
}
