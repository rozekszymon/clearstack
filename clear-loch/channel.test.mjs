import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { channelInfo, legacyRooms, legacyTopics, readMessages } from './channel.mjs';

const cli = fileURLToPath(new URL('./channel.mjs', import.meta.url));

function fixture(t) {
  const tmp = realpathSync(tmpdir());
  const directory = mkdtempSync(join(tmp, "loch test ' "));
  t.after(() => {
    assert.equal(dirname(realpathSync(directory)), tmp);
    rmSync(directory, { force: true, recursive: true });
  });
  const cwd = join(directory, 'project');
  mkdirSync(cwd);
  const room = 'deadbeef';
  const run = (...args) =>
    execFileSync(process.execPath, ['--no-warnings', cli, directory, room, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: 'pipe',
      windowsHide: true,
    }).trim();
  return { directory, cwd, room, run, agent: 'claude', peers: ['codex', 'gemini'] };
}

test('standalone room handles separate CLI processes, literal messages and clean project', (t) => {
  const ctx = fixture(t);
  const info = channelInfo(ctx);
  assert.match(info, /60 sekund/);
  assert.match(channelInfo({ ...ctx, lang: 'en' }), /60 seconds/);
  assert.ok(info.includes(cli) && info.includes(process.execPath) && !info.includes('vfx_talk'));
  assert.deepEqual(readMessages(ctx), []);
  assert.equal(ctx.run('codex', 'read'), '');
  assert.deepEqual(readdirSync(ctx.directory), ['project']);
  const text = '<script> $env:PATH & $(Get-Date) 🌊 Zażółć';
  const start = Date.now();
  assert.equal(ctx.run('claude', 'offer', text), '1');
  const { created, ...message } = JSON.parse(ctx.run('codex', 'read'));
  assert.ok(created >= start && created <= Date.now());
  assert.deepEqual(message, {
    id: 1,
    agent: 'claude',
    kind: 'offer',
    body: text,
  });
  assert.equal(ctx.run('gemini', 'result', 'OK'), '2');
  assert.deepEqual(
    readMessages(ctx).map((m) => m.id),
    [1, 2],
  );
  assert.deepEqual(readMessages({ ...ctx, room: 'faee1234' }), []);
  assert.deepEqual(readdirSync(ctx.cwd), []);
});

test('opening a standalone archive does not add a date to old messages, even after a new post', (t) => {
  const ctx = fixture(t);
  const db = new DatabaseSync(join(ctx.directory, 'channel-deadbeef.sqlite'));
  try {
    db.exec(`CREATE TABLE messages (id INTEGER PRIMARY KEY, agent TEXT, kind TEXT, body TEXT, topic TEXT);
      INSERT INTO messages VALUES(1, 'claude', 'offer', 'old', 'duo.deadbeef')`);
    assert.equal(readMessages(ctx)[0].created, null);
    assert.equal(db.prepare('PRAGMA table_info(messages)').all().length, 5);
  } finally {
    db.close();
  }
  ctx.run('codex', 'result', 'new');
  const [first, last] = readMessages(ctx);
  assert.equal(first.created, null);
  assert.ok(last.created > 0);
  assert.deepEqual(readMessages({ ...ctx, topic: '' }), []);
  assert.deepEqual(legacyRooms(ctx.cwd), []);
});

function game(t) {
  const ctx = fixture(t);
  for (const relative of ['tools/vfx_talk.py', 'docs/game/loch/studio.md']) {
    const path = join(ctx.cwd, relative);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, 'do not execute');
  }
  const folder = join(ctx.cwd, 'kresy_work/vfx-talk');
  mkdirSync(folder, { recursive: true });
  return { ...ctx, path: join(folder, 'studio.sqlite') };
}

test('old project channels can be paged by exclusive id, oldest first', (t) => {
  const ctx = game(t);
  const info = channelInfo(ctx);
  for (const part of [
    'vfx-loch',
    'fable_deadbeef',
    'gemini_deadbeef',
    '--topic duo.deadbeef',
    'tools/vfx_talk.py',
  ]) {
    assert.ok(info.includes(part));
  }
  assert.deepEqual(readMessages(ctx), []);
  const db = new DatabaseSync(ctx.path);
  try {
    db.exec(
      'CREATE TABLE messages (id INTEGER PRIMARY KEY, agent TEXT, kind TEXT, body TEXT, topic TEXT); BEGIN',
    );
    const add = db.prepare('INSERT INTO messages (agent, kind, body, topic) VALUES (?,?,?,?)');
    for (let i = 0; i < 102; i++) add.run('codex_deadbeef', 'offer', 'tekst', 'duo.deadbeef');
    add.run('fable_deadbeef', 'result', 'Gotowe', 'duo.deadbeef');
    add.run('gemini_12345678', 'result', 'POZA', 'duo.12345678');
    db.exec('COMMIT');
    const rows = readMessages(ctx);
    assert.equal(rows.length, 100);
    assert.deepEqual(rows[0], { id: 4, agent: 'codex', kind: 'offer', body: 'tekst', created: null });
    assert.deepEqual(rows.at(-1), {
      id: 103,
      agent: 'claude',
      kind: 'result',
      body: 'Gotowe',
      created: null,
    });
    assert.equal(readMessages({ ...ctx, limit: 999 }).length, 101);
    assert.deepEqual(
      readMessages({ ...ctx, before: rows[0].id, limit: 2 }).map((r) => r.id),
      [2, 3],
    );
    assert.deepEqual(readMessages({ ...ctx, before: 1 }), []);
    assert.throws(() => readMessages({ ...ctx, before: '1' }), RangeError);
    assert.throws(() => readMessages({ ...ctx, limit: -1 }), RangeError);
    assert.equal(legacyRooms(ctx.cwd)[0].created, null);
    assert.equal(db.prepare('SELECT count(*) AS n FROM messages').get().n, 104);
  } finally {
    db.close();
  }
});

test('index older channels without images or task files, separate unscoped messages and exclude locks', (t) => {
  const ctx = game(t);
  assert.deepEqual(legacyTopics(ctx.cwd), []);
  const db = new DatabaseSync(ctx.path);
  try {
    db.exec(`CREATE TABLE messages (id INTEGER PRIMARY KEY, agent TEXT, kind TEXT, body TEXT, topic TEXT, utc TEXT);
      INSERT INTO messages(agent,kind,body,topic,utc) VALUES
      ('codex_deadbeef','offer','A','duo.deadbeef','2026-03-01 02:03:04'),
      ('fable_deadbeef','result','B','duo.deadbeef','2026-03-01 02:04:05.321'),
      ('codex','claim','not a message','effect.water',NULL),
      ('fable','release','not a message','effect.water',NULL),
      ('codex','result','secret','file.tools',NULL),
      ('codex','result','bad','duo.1234567z',NULL),
      ('fable','ack','general','','2026-03-01 02:03:04'),
      ('codex_profiles','offer','C','effect.water','2026-03-01 02:04:05.321'),
      ('codex','result','D','effect.water','invalid')`);
    const start = Date.UTC(2026, 2, 1, 2, 3, 4);
    const end = Date.UTC(2026, 2, 1, 2, 4, 5, 321);
    assert.deepEqual(legacyRooms(ctx.cwd), [
      { id: 'deadbeef', created: start, updated: end, count: 2, agents: ['claude', 'codex'] },
    ]);
    assert.deepEqual(legacyTopics(ctx.cwd), [
      { topic: 'effect.water', created: end, updated: end, count: 2, agents: ['codex', 'codex_profiles'] },
      { topic: '', created: start, updated: start, count: 1, agents: ['claude'] },
    ]);
    assert.deepEqual(
      readMessages(ctx).map((m) => m.created),
      [start, end],
    );
    assert.deepEqual(
      readMessages({ ...ctx, topic: '' }).map((m) => m.body),
      ['general'],
    );
    const water = readMessages({ ...ctx, topic: 'effect.water' });
    assert.deepEqual(
      water.map((m) => m.body),
      ['C', 'D'],
    );
    assert.equal(water[1].created, null);
    for (const topic of ['duo.deadbeef', 'file.tools', 'file.*', "x' OR 1=1", null])
      assert.deepEqual(readMessages({ ...ctx, topic }), []);
  } finally {
    db.close();
  }
});

test('rejects invalid names, paths, room identifiers and oversized or empty submissions', (t) => {
  const ctx = fixture(t);
  for (const invalid of [{ room: '../file' }, { agent: 'a & b' }, { directory: '.' }, { peers: ['a\nb'] }]) {
    assert.throws(() => channelInfo({ ...ctx, ...invalid }));
  }
  for (const args of [
    ['codex', 'offer', ' '],
    ['claude', 'result', 'X'.repeat(2001)],
    ['bad!', 'offer', 'abc'],
  ]) {
    assert.throws(() => ctx.run(...args));
  }
  assert.deepEqual(readdirSync(ctx.directory), ['project']);
});
