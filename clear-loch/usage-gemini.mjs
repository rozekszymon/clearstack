import { DatabaseSync } from 'node:sqlite';
import { lstatSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

// agy stores per-generation usage in an internal protobuf. Ignore unknown
// fields and reject incompatible layouts. Never decode text or retrieve steps.
// Field notes: https://github.com/miiiiiiich/agent-walker/blob/main/docs/agy.md
function* fields(bytes) {
  let at = 0;
  const integer = () => {
    let value = 0;
    for (let n = 0; n < 10 && at < bytes.length; n++) {
      const b = bytes[at++];
      value += (b & 127) * 2 ** (7 * n);
      if (b < 128) return value;
    }
    throw Error('Invalid varint');
  };
  while (at < bytes.length) {
    const tag = integer();
    if (tag < 8 || tag > 0xffffffff) throw Error('Invalid field');
    const field = tag >>> 3,
      wire = tag & 7;
    if (wire === 0) yield [field, integer()];
    else {
      const length = wire === 2 ? integer() : wire === 1 ? 8 : wire === 5 ? 4 : -1;
      if (length < 0 || length > bytes.length - at) throw Error('Invalid field length');
      if (wire === 2) yield [field, bytes.subarray(at, at + length)];
      at += length;
    }
  }
}

// The provider reports a context budget separately from billable usage.
// https://github.com/volobado/antigravity-gemini-usage-widget/blob/main/docs/ARCHITECTURE.md
function context(model, lastInput) {
  try {
    const metadata = new Map(fields(model)).get(9);
    if (metadata) {
      const accounting = new Map(fields(metadata)).get(10);
      if (accounting) {
        const values = new Map(fields(accounting));
        const contextUsed = values.get(1),
          contextLimit = values.get(4);
        if (
          Number.isSafeInteger(contextUsed) &&
          Number.isSafeInteger(contextLimit) &&
          contextUsed > 0 &&
          contextUsed <= contextLimit
        ) {
          return {
            lastInput,
            contextUsed,
            contextLimit,
            remaining: Math.round((100 * (contextLimit - contextUsed)) / contextLimit),
          };
        }
      }
    }
  } catch {
    // Missing or version-specific context fields do not invalidate usage totals.
  }
  return { lastInput, contextUsed: lastInput || null, contextLimit: null, remaining: null };
}

function usage(bytes, seen) {
  for (const [outer, model] of fields(bytes)) {
    if (outer !== 1) continue;
    for (const [inner, counters] of fields(model)) {
      if (inner !== 4) continue;
      const values = new Map(fields(counters));
      const [input, output, write, read, thinking, response] = [2, 3, 4, 5, 9, 10].map(
        (key) => values.get(key) ?? 0,
      );
      if (
        ![input, output, write, read, thinking, response].every(Number.isSafeInteger) ||
        output !== thinking + response
      )
        throw Error('Unrecognized agy counters');
      const identifier = values.get(11);
      if (identifier?.length) {
        const digest = createHash('sha256').update(identifier).digest('hex');
        if (seen.has(digest)) return null;
        seen.add(digest);
      }
      const lastInput = input + write + read;
      return { tokens: lastInput + output, model, lastInput };
    }
  }
  throw Error('Missing agy counters');
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.db$/i;
function readRoom(file, room, agent, seen) {
  const info = lstatSync(file);
  if (!info.isFile() || info.nlink !== 1 || !info.size) return 0;
  for (const suffix of ['-shm', '-wal', '-journal']) {
    const extra = lstatSync(file + suffix, { throwIfNoEntry: false });
    if (extra && (!extra.isFile() || extra.nlink !== 1)) return 0;
  }
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON; PRAGMA busy_timeout = 0');
    // Match the exact agent declaration in the original LOCH header, never
    // peer references, later turns, a working directory or a time window.
    const prefix = 'LOCH duo.' + room + '. ';
    const ids = [agent + '.', agent + '_' + room + '.'];
    const headers = ids.flatMap((id) => [
      prefix + 'Twój identyfikator to ' + id,
      prefix + 'Your agent ID is ' + id,
    ]);
    const owns = db
      .prepare(
        'SELECT 1 FROM steps WHERE idx=0 AND step_type=14 AND ' +
          '(' + headers.map(() => 'instr(step_payload, ?) > 0').join(' OR ') + ')',
      )
      .get(...headers);
    if (!owns) return 0;
    let total = 0;
    let latest;
    const rows = db.prepare(
      'SELECT CASE WHEN length(data)<=16777216 THEN data END AS data FROM gen_metadata ORDER BY idx DESC',
    );
    for (const row of rows.iterate()) {
      const part = usage(row.data, seen);
      if (!part) continue;
      latest ??= context(part.model, part.lastInput);
      total += part.tokens;
    }
    return { total, latest };
  } finally {
    db.close();
  }
}

export function geminiMeter(directory) {
  const cache = new Map();
  return async function geminiUsage(room, agent) {
    if (
      typeof room !== 'string' ||
      !/^[0-9a-f]{8}$/.test(room) ||
      typeof agent !== 'string' ||
      !/^gemini[2-8]?$/.test(agent)
    )
      return null;
    const key = room + '/' + agent;
    const old = cache.get(key);
    if (old && old.until > Date.now()) return old.value;
    let value = null;
    try {
      const seen = new Set();
      let tokens = 0,
        latest = null,
        conversations = 0;
      if (!lstatSync(directory).isDirectory()) return null;
      for (const name of readdirSync(directory)) {
        if (!uuid.test(name)) continue;
        const part = readRoom(join(directory, name), room, agent, seen);
        if (!part?.total) continue;
        tokens += part.total;
        latest = part.latest;
        conversations++;
      }
      // Restarts can create multiple conversations. Never choose a "latest"
      // context from filesystem order or combine separate context windows.
      if (Number.isSafeInteger(tokens) && tokens > 0)
        value = Object.freeze({
          tokens,
          kind: 'total',
          estimated: true,
          ...(conversations === 1
            ? latest
            : { lastInput: null, contextUsed: null, contextLimit: null, remaining: null }),
        });
    } catch {
      // Missing data, incompatible schema, or active writer. Retry after the TTL.
    }
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    cache.set(key, { value, until: Date.now() + 5000 });
    return value;
  };
}
export const geminiUsage = geminiMeter(join(homedir(), '.gemini', 'antigravity-cli', 'conversations'));
