import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, mkdir, writeFile, appendFile, realpath, rm } from 'node:fs/promises';
import { codexUsage } from './usage-codex.mjs';

const room = 'abc01234';
const started = new Date(2026, 1, 1, 9, 10, 0).getTime();
const meta = { type: 'session_meta', payload: { source: 'cli' } };
const task = (agent, en = false) => ({
  type: 'response_item',
  payload: {
    type: 'message',
    role: 'user',
    content: [
      {
        type: 'input_text',
        text: en
          ? 'Work in ClearLOCH.\nLOCH duo.' + room + '. Your agent ID is ' + agent + '.'
          : 'Pracujesz w ClearLOCH.\nLOCH duo.' +
            room +
            '. Twój identyfikator to ' +
            agent +
            '_' +
            room +
            '.\nPartner codex2.',
      },
    ],
  },
});
const count = (n) => ({
  type: 'event_msg',
  payload: {
    type: 'token_count',
    info: {
      total_token_usage: { total_tokens: n },
      last_token_usage: { total_tokens: 13 },
    },
  },
});
const lines = (...objects) => objects.map((v) => JSON.stringify(v) + '\n').join('');

test('context uses only the last model call and decreases after compaction, even as the session total increases', async (t) => {
  const log = await fixture(t);
  const event = (tokens, used, limit) => {
    const entry = count(tokens);
    entry.payload.info.model_context_window = limit;
    entry.payload.info.last_token_usage = {
      total_tokens: used,
      input_tokens: used - 45,
      output_tokens: 45,
      cached_input_tokens: used - 100,
      reasoning_output_tokens: 10,
    };
    return entry;
  };
  const file = await log(12, meta, task('codex'), event(9897561, 129332, 258400));
  const read = () => codexUsage(room, 'codex');
  assert.deepEqual(await read(), {
    tokens: 9897561,
    kind: 'total',
    contextUsed: 129332,
    contextLimit: 258400,
    remaining: 50,
    estimated: true,
  });
  let time = Date.now();
  t.mock.method(Date, 'now', () => time);
  await appendFile(file, lines(event(9910000, 25840, 258400)));
  time += 2000;
  assert.deepEqual(await read(), {
    tokens: 9910000,
    kind: 'total',
    contextUsed: 25840,
    contextLimit: 258400,
    remaining: 90,
    estimated: true,
  });
  for (const [used, limit] of [
    [2500, 0],
    [999999, 258400],
    [null, 258400],
    [2500, null],
  ]) {
    await appendFile(file, lines(event(9920000, used, limit)));
    time += 2000;
    assert.deepEqual(await read(), { tokens: 9920000, kind: 'total', remaining: null });
  }
});

async function fixture(t) {
  const tmp = await realpath(os.tmpdir());
  const root = await mkdtemp(path.join(tmp, 'loch-counter-'));
  const previous = { CODEX_HOME: process.env.CODEX_HOME, LOCALAPPDATA: process.env.LOCALAPPDATA };
  t.after(async () => {
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    assert.equal(path.dirname(await realpath(root)), tmp);
    await rm(root, { recursive: true, force: true });
  });
  process.env.CODEX_HOME = process.env.LOCALAPPDATA = root;
  const local = path.join(root, 'ClearStack', 'LOCH');
  await mkdir(local, { recursive: true });
  await writeFile(
    path.join(local, 'projects.json'),
    JSON.stringify({
      rooms: [{ id: room, created: started, team: [{ id: 'codex' }, { id: 'codex2' }, { id: 'codex3' }] }],
    }),
  );
  const dir = path.join(root, 'sessions', '2026', '02', '01');
  await mkdir(dir, { recursive: true });
  return async (second, ...events) => {
    const file = path.join(dir, 'rollout-2026-02-01T09-10-' + second + '-1111-2222.jsonl');
    await writeFile(file, lines(...events));
    return file;
  };
}

test('only CLI startup identity qualifies, never parent, other slot, task mention or subagent', async (t) => {
  const log = await fixture(t);
  await log(11, meta, task('codex'), count(12), count(435), count(null));
  await log(12, meta, task('codex2', true), count(301));
  await log(13, { ...meta, payload: { source: 'cli', forked_from_id: 'other' } }, task('codex'), count(982));
  await log(14, { ...meta, payload: { source: 'vscode' } }, task('codex'), count(999));
  await log(
    15,
    meta,
    { type: 'event_msg', payload: { type: 'user_message', message: 'normal chat' } },
    task('codex'),
    count(131),
  );
  await log(16, meta, task('codex3'), { type: 'response_item', payload: count(35).payload });
  assert.deepEqual(await codexUsage(room, 'codex'), { tokens: 435, kind: 'total', remaining: null });
  assert.deepEqual(await codexUsage(room, 'codex2'), { tokens: 301, kind: 'total', remaining: null });
  assert.equal(await codexUsage(room, 'codex3'), null);
  for (const id of ['codex4', 'claude', 'codex1', '../codex', null])
    assert.equal(await codexUsage(room, id), null);
  assert.equal(await codexUsage('12345678', 'codex'), null);
  assert.equal(await codexUsage(room, 'codex', started + 90000), null);
});

test('coalesces reads, tolerates partial lines, refreshes the total without adding old counters', async (t) => {
  const log = await fixture(t);
  const file = await log(19, meta, task('codex'), count(160));
  const read = () => codexUsage(room, 'codex', started);
  const [a, b] = await Promise.all([read(), read()]);
  assert.equal(a.tokens, 160);
  assert.deepEqual(a, b);
  await appendFile(file, lines(count(235)) + '{"type":"event_msg","payload":{"type":"token_count"');
  assert.equal((await read()).tokens, 160);
  const time = Date.now();
  t.mock.method(Date, 'now', () => time + 3000);
  assert.equal((await read()).tokens, 235);
});
