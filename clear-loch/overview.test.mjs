import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { legacyOverview, overview } from './overview.mjs';

const repo = realpathSync.native(import.meta.dirname);
const other = join(repo, 'public');
const projects = [
  { id: 'a', path: repo },
  { id: 'b', path: other },
];
const noMatch = { matched: false, rooms: [] };
const baseTime = 1800000000000;
const room = (i, state = 'running', extra = {}) => ({
  id: i.toString(16).padStart(8, '0'),
  project: 'a',
  updated: baseTime + i,
  title: 'Private task',
  last: { body: 'Private message' },
  members: [{ id: 'codex2', state, reason: 'Private prompt', usage: { tokens: 1200 } }],
  ...extra,
});
const safe = (i, status) => ({
  id: room(i).id,
  updated: baseTime + i,
  members: [{ id: 'codex2', status }],
});

test('overview requires exactly one canonical local project and never reads unrelated rooms', () => {
  const unexpected = () => assert.fail('Unexpected room read');
  for (const path of [null, 12, '.', 'a', join(repo, 'missing'), '//server/share', join(repo, '..')]) {
    assert.deepEqual(overview(path, projects, [room(1)], unexpected), noMatch);
  }
  assert.deepEqual(overview(repo, projects.concat(projects[0]), [room(1)], unexpected), noMatch);
  assert.deepEqual(overview(other, projects, [room(1)], unexpected), { matched: true, rooms: [] });
  assert.deepEqual(overview(repo + '/public/..', projects, [room(1)]), {
    matched: true,
    rooms: [safe(1, 'running')],
  });
});

test('overview exposes only validated ids, timestamps and statuses, with three recent ended sessions', () => {
  const records = [
    room(1),
    room(2, 'exited'),
    room(9, 'failed'),
    room(5, 'archived'),
    room(4, 'exited'),
    room(7, 'waiting'),
    room(13, 'running', { project: 'b' }),
    room(15, 'running', { external: true }),
    room(32, 'running', { id: 'private' }),
    room(33, 'running', { members: [{ id: 'private', state: 'running' }] }),
    room(8, 'running', {
      members: [
        {
          id: 'codex2',
          state: 'running',
          activity: { signal: { kind: 'review', detail: 'Private request' } },
        },
        { id: 'claude', state: 'running', activity: { hasDraft: true, detail: 'Private draft' } },
        { id: 'gemini', state: 'Private status' },
      ],
    }),
  ];
  const result = overview(repo, projects, records);
  const newest = safe(8, 'review');
  newest.members.push({ id: 'claude', status: 'draft' }, { id: 'gemini', status: 'offline' });
  assert.deepEqual(result, {
    matched: true,
    rooms: [
      newest,
      safe(7, 'waiting'),
      safe(1, 'running'),
      safe(9, 'failed'),
      safe(5, 'archived'),
      safe(4, 'exited'),
    ],
  });
});

const snapshot = (seq, data, reset = false) => ({ state: 'running', rows: 24, cols: 90, seq, data, reset });
const clear = '\x1b[2J\x1b[H';

test('legacy mirrors coalesce viewers, read only the selected live agents and follow the current screen', async (t) => {
  let now = baseTime,
    lists = 0;
  const calls = [];
  const frames = [
    snapshot(1, '\x1b[6n● Do oceny: Poprawiony formularz.', true),
    snapshot(2, clear + 'Allow this action? [y/N]'),
    snapshot(3, '⚠ Individual quota reached.', true),
  ];
  const mirror = legacyOverview(
    async () => {
      lists++;
      return [
        room(1),
        room(2, 'exited'),
        room(3, 'running', { project: 'b' }),
        room(4, 'running', { external: true }),
      ];
    },
    async (target) => {
      calls.push(target);
      return frames.shift();
    },
    () => now,
  );
  t.after(() => mirror.close());
  const peek = () => mirror.get(repo, projects);
  const expected = (status) => ({ matched: true, rooms: [safe(1, status), safe(2, 'exited')] });
  assert.deepEqual(await mirror.get('not a project', projects), noMatch);
  assert.deepEqual(await Promise.all([peek(), peek()]), [expected('review'), expected('review')]);
  assert.deepEqual(await peek(), expected('review'));
  assert.equal(lists, 1);
  now += 2000;
  assert.deepEqual(await peek(), expected('waiting'));
  now += 2000;
  assert.deepEqual(await peek(), expected('quota'));
  assert.deepEqual(
    calls,
    [-1, 1, 2].map((after) => ({ room: room(1).id, agent: 'codex2', after })),
  );
});

test('failed reads reset a single mirror, closed sessions cannot reuse the old terminal', async () => {
  let now = baseTime,
    ended = false;
  const offsets = [];
  const mirror = legacyOverview(
    async () => [room(1, ended ? 'exited' : 'running')],
    async ({ after }) => {
      offsets.push(after);
      if (offsets.length === 2) throw Error('Private connection error');
      return snapshot(1, 'Ready');
    },
    () => now,
  );
  const peek = async () => {
    now += 2000;
    return (await mirror.get(repo, projects)).rooms[0];
  };
  assert.deepEqual(await peek(), safe(1, 'running'));
  assert.deepEqual(await peek(), safe(1, 'offline'));
  assert.deepEqual(await peek(), safe(1, 'running'));
  ended = true;
  assert.deepEqual(await peek(), safe(1, 'exited'));
  ended = false;
  assert.deepEqual(await peek(), safe(1, 'running'));
  mirror.close();
  assert.deepEqual(await mirror.get(repo, projects), noMatch);
  assert.deepEqual(offsets, [-1, 1, -1, -1]);
});
