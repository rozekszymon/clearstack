import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeApp } from './server.mjs';

const requestId = () => randomBytes(16).toString('hex');
const member = (id, model = '', effort = '') => ({
  id,
  model,
  effort,
  role: 'Rola ' + id,
  enabled: true,
  mode: '',
  verbose: false,
});
const team = [
  member('codex', 'gpt-6.3-astra', 'max'),
  member('codex2', 'gpt-6.2-sol', 'low'),
  member('codex3', 'gpt-6.2-astra', 'medium'),
  member('claude', 'fable', 'high'),
];
const load = async () =>
  ['codex', 'claude', 'gemini', 'copilot'].map((id) => ({
    id,
    cli: id,
    name: id,
    available: true,
    command: 'fake-' + id,
    args: [],
    modes: [{ id: '' }, { id: id === 'codex' ? 'read-only' : 'plan' }],
    efforts: ['low', 'medium', 'high', 'max'],
    verbose: true,
  }));

async function fixture(t) {
  const base = fs.realpathSync.native(tmpdir());
  const root = fs.mkdtempSync(path.join(base, 'parallel-loch-'));
  const home = path.join(root, 'private');
  const folder = path.join(root, 'sample');
  fs.mkdirSync(folder);
  const terminals = [];
  function spawn(opts, id) {
    const calls = [];
    terminals.push({ opts, id, calls });
    return {
      summary: () => ({ state: 'running' }),
      read: () => ({ seq: 1, data: id, reset: false }),
      write: (text) => {
        calls.push(text);
        return true;
      },
      stop: () => true,
    };
  }
  let server;
  async function close() {
    if (server?.listening) {
      const done = once(server, 'close');
      server.close();
      await done;
    }
  }
  t.after(async () => {
    await close();
    assert.equal(path.dirname(fs.realpathSync.native(root)), base);
    fs.rmSync(root, { recursive: true, force: true });
  });
  async function start() {
    await close();
    server = await makeApp({ home, load, spawn, testing: true });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const page = await (await fetch(origin)).text();
    const token = page.match(/[a-f0-9]{64}/)?.[0];
    assert.ok(token);
    return async (api, data = {}, status = 200) => {
      const res = await fetch(origin + '/api/' + api, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { Origin: origin, 'X-Loch-Token': token, 'Content-Type': 'application/json' },
      });
      const body = await res.json();
      assert.equal(res.status, status, api + ' ' + JSON.stringify(body).slice(0, 150));
      return body;
    };
  }
  const send = await start();
  const { id: project } = await send('import', { path: folder });
  const job = (members) => ({
    project,
    team: members,
    strategy: 'parallel',
    task: 'Próba',
    requestId: requestId(),
  });
  return { home, terminals, project, start, send, job };
}

test('three Codex profiles and Claude share a channel but keep their own model, prompt, terminal and saved settings', async (t) => {
  const { home, terminals, project, start, send, job } = await fixture(t);
  const task = job(team);
  await send('settings', { project, team, strategy: 'parallel' });
  const { id: room, members } = await send('launch', task);
  const ids = team.map((s) => s.id);
  assert.deepEqual(
    members.map((s) => s.id),
    ids,
  );
  assert.deepEqual(
    terminals.map((s) => s.id),
    ids,
  );
  const prompts = new Set();
  for (const { id, opts } of terminals) {
    const { role, model, effort } = team.find((s) => s.id === id);
    const isCodex = id.startsWith('codex');
    assert.equal(opts.command, isCodex ? 'fake-codex' : 'fake-claude');
    assert.ok(opts.args.includes(model));
    assert.ok(opts.args.includes(isCodex ? 'model_reasoning_effort=' + effort : effort));
    const prompt = opts.args.at(-1);
    prompts.add(prompt);
    assert.ok(prompt.includes('duo.' + room));
    assert.ok(prompt.includes('Twój identyfikator to ' + id + '.'));
    assert.ok(prompt.includes(role));
    assert.equal((await send('read', { room, agent: id, after: 0 })).data, id);
  }
  assert.equal(prompts.size, team.length);
  await send('input', { room, agent: 'codex2', data: '2\r' });
  assert.deepEqual(
    terminals.map((s) => s.calls),
    [[], ['2\r'], [], []],
  );
  // Exercise the real local channel writer, but no AI executables.
  const channel = fileURLToPath(new URL('./channel.mjs', import.meta.url));
  for (const agent of ids) {
    execFileSync(process.execPath, [
      '--no-warnings',
      channel,
      path.join(home, 'rooms', room),
      room,
      agent,
      'offer',
      agent,
    ]);
  }
  assert.deepEqual(
    (await send('messages', { room })).map((m) => m.agent),
    ids,
  );
  const restart = await start();
  assert.deepEqual((await restart('init')).projects.find((p) => p.id === project).settings, team);
  const saved = await restart('room', { room });
  assert.deepEqual(saved.team, team);
  assert.ok(saved.members.every((s) => s.state === 'archived'));
  assert.deepEqual(
    (await restart('messages', { room })).map((m) => m.agent),
    ids,
  );
  assert.equal((await restart('launch', task)).id, room);
  assert.equal(terminals.length, 4);
});

test('only numbered slots 2 through 8 are valid and no more than eight enabled agents can launch', async (t) => {
  const { terminals, send, job } = await fixture(t);
  const eight = Array.from({ length: 8 }, (_, i) => member(i ? 'codex' + (i + 1) : 'codex'));
  for (const id of [
    'codex0',
    'codex1',
    'codex9',
    'codex02',
    'codex22',
    'codex-2',
    'agent2',
    'claude0',
    ['codex'],
  ]) {
    await send('launch', job([member(id)]), 400);
  }
  await send('launch', job([member('codex2'), member('codex2')]), 400);
  await send('launch', job([...eight, member('claude')]), 400);
  assert.equal(terminals.length, 0);
  assert.deepEqual(await send('rooms'), []);
  const boundary = await send('launch', job(eight));
  assert.equal(boundary.members.length, 8);
  const other = await send('launch', {
    ...job(['claude', 'claude2', 'gemini', 'gemini2', 'copilot', 'copilot2'].map((id) => member(id))),
    strategy: 'review',
  });
  assert.equal(other.members.length, 6);
  for (const { opts, id } of terminals.slice(8)) {
    assert.equal(opts.command, 'fake-' + id.replace(/2$/, ''));
    assert.ok(opts.args.includes('plan'));
  }
});
