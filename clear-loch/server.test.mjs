import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { request } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import { makeApp } from './server.mjs';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const requestId = () => randomBytes(16).toString('hex');
const member = (id, opts = {}) => ({
  id,
  enabled: true,
  role: 'Kontrola jakości',
  mode: '',
  model: '',
  effort: '',
  verbose: false,
  ...opts,
});
const team = [
  member('codex', { mode: 'read-only', effort: 'high', verbose: true }),
  member('claude', { mode: 'plan', model: 'sonnet', verbose: true }),
  member('gemini', { mode: 'plan' }),
];
const task = 'Sprawdź efekt <światło> i "wodę" & tekst $x.';
const submission = (project) => ({
  requestId: requestId(),
  project,
  strategy: 'parallel',
  team,
  task,
  images: [png],
});

function requestTo(port, method, url, headers = {}, body = '') {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, method, path: url, headers }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (raw += chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, raw }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function fixture(t, options = {}) {
  const tmp = fs.realpathSync.native(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(tmp, 'server-loch-'));
  const home = path.join(dir, 'LOCH data');
  const projectA = path.join(dir, 'A żółć'),
    projectB = path.join(dir, 'B');
  fs.mkdirSync(projectA);
  fs.mkdirSync(projectB);
  const spawned = [];
  const load = async () =>
    ['codex', 'claude', 'gemini', 'copilot'].map((id) => ({
      id,
      name: id,
      cli: id,
      available: id !== 'copilot',
      command: 'fake-' + id,
      args: ['fixture'],
      modes: [{ id: '' }, { id: id === 'codex' ? 'read-only' : 'plan' }],
      efforts: ['high'],
      verbose: id !== 'gemini',
      verbosityLevels: id === 'codex' ? ['low', 'medium', 'high'] : [],
      webSearchModes: id === 'codex' ? ['cached', 'live', 'disabled'] : [],
      restrictTools: id === 'claude' ? ['Bash', 'Edit'] : [],
    }));
  function spawn(opts, id) {
    if (options.fail === id) throw new Error('test launch failed');
    const calls = [];
    const state = {
      state: 'waiting',
      reason: 'Czy zatwierdzasz?',
      exitCode: null,
      cols: opts.cols,
      rows: opts.rows,
      seq: 1,
    };
    spawned.push({ id, opts, calls, state });
    return {
      summary: () => ({ ...state }),
      read(after) {
        calls.push(['read', after]);
        return { data: after === 1 ? '' : 'zgoda?', reset: false, seq: 1 };
      },
      write(text) {
        calls.push(['input', text]);
        state.state = 'running';
        state.reason = '';
        return true;
      },
      resize(cols, rows) {
        calls.push(['resize', cols, rows]);
        Object.assign(state, { cols, rows });
        return true;
      },
      stop() {
        calls.push(['stop']);
        if (options.deferExit) {
          options.deferExit(state);
          return true;
        }
        state.state = 'exited';
        state.exitCode = 0;
        return true;
      },
    };
  }
  let server;
  const close = async () => {
    if (server?.listening) {
      server.close();
      await once(server, 'close');
    }
  };
  t.after(async () => {
    await close();
    assert.equal(path.dirname(fs.realpathSync.native(dir)), tmp);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  async function start() {
    await close();
    server = await makeApp({ home, load, spawn, testing: true, restartTimeoutMs: options.restartTimeoutMs });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const port = server.address().port;
    const get = (url, headers) => requestTo(port, 'GET', url, headers);
    const index = await get('/');
    assert.equal(index.status, 200, 'Expected the launcher form at GET /');
    const token = index.raw.match(/[a-f0-9]{64}/)?.[0];
    assert.ok(token);
    async function send(api, data = {}, status = 200, headers = {}) {
      const body = JSON.stringify(data);
      const response = await requestTo(
        port,
        'POST',
        '/api/' + api,
        {
          Origin: 'http://127.0.0.1:' + port,
          'X-Loch-Token': token,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          ...headers,
        },
        body,
      );
      assert.equal(
        response.status,
        status,
        api + ' returned ' + response.status + ': ' + response.raw.slice(0, 200),
      );
      return JSON.parse(response.raw);
    }
    return { get, send, token, index };
  }
  return { home, projectA, projectB, spawned, start, ...(await start()) };
}

test('only same-origin, authenticated POSTs can mutate state', async (t) => {
  const { send, get, index, projectA, spawned } = await fixture(t);
  assert.equal(index.headers['cache-control'], 'no-store');
  assert.match(index.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(index.headers['x-frame-options'], 'DENY');
  assert.deepEqual(JSON.parse((await get('/health')).raw), { app: 'clear-loch', testing: true });
  assert.equal((await get('/', { Host: 'localhost:1' })).status, 403);
  assert.equal((await get('/api/launch')).status, 404);
  for (const headers of [
    { Host: 'invalid.test' },
    { Origin: 'https://invalid.test' },
    { Origin: 'null' },
    { 'X-Loch-Token': '' },
    { 'X-Loch-Token': 'z'.repeat(64) },
  ]) {
    await send('import', { path: projectA }, 403, headers);
  }
  await send('import', { path: projectA }, 400, { 'Content-Type': 'text/plain' });
  const meta = await send('init');
  assert.deepEqual(meta.projects, []);
  assert.equal(meta.providers.length, 4);
  assert.ok(meta.providers.every((p) => !('command' in p) && !('args' in p)));
  assert.deepEqual(spawned, []);
});

test('live attachments belong to the selected active room and never start or answer an agent', async (t) => {
  const { projectA, send, home, spawned, start } = await fixture(t);
  const project = await send('import', { path: projectA });
  const { id: room } = await send('launch', submission(project.id));
  assert.equal((await send('init')).noteImages, true);
  const input = { room, images: [png, png], directory: projectA };
  await send('note-images', input, 403, { 'X-Loch-Token': 'bad' });
  await send('note-images', input, 403, { Origin: 'https://example.com' });
  await send('note-images', { ...input, room: '../rooms' }, 400);
  await send('note-images', { ...input, images: ['bogus'] }, 400);
  const { paths } = await send('note-images', input);
  assert.equal(new Set(paths).size, 2);
  for (const name of paths) {
    assert.equal(path.dirname(name), path.join(home, 'rooms', room));
    assert.equal(fs.readFileSync(name, 'base64'), png);
  }
  assert.equal(spawned.length, team.length);
  assert(spawned.every((s) => !s.calls.length));
  assert.deepEqual((await send('room', { room })).files, ['screen-01.png']);
  const second = await start();
  await second.send('note-images', input, 400);
});

test('independent projects, settings, simultaneous launches, shared screenshots and restart', async (t) => {
  const { projectA, projectB, send, home, spawned, start, token } = await fixture(t);
  const a = await send('import', { path: projectA, name: 'Gra' });
  const b = await send('import', { path: projectB });
  assert.notEqual(a.id, b.id);
  assert.equal((await send('import', { path: projectA })).id, a.id);
  const prefs = await send('settings', { project: a.id, team, strategy: 'parallel' });
  assert.deepEqual(prefs.projects.find((p) => p.id === a.id).settings, team);
  assert.deepEqual(prefs.projects.find((p) => p.id === b.id).settings, []);
  const job = submission(a.id);
  const [first, again] = await Promise.all([send('launch', job), send('launch', job)]);
  assert.deepEqual(first, again);
  assert.equal(spawned.length, 3);
  assert.equal(first.members.length, 3);
  assert.ok(first.members.every((a) => a.state === 'waiting' && a.reason === 'Czy zatwierdzasz?'));
  await send('launch', { ...job, task: 'Podmieniona treść' }, 400);
  const room = first.id;
  const picture = path.join(home, 'rooms', room, 'screen-01.png');
  assert.equal(fs.readFileSync(picture).toString('base64'), png);
  for (const { id, opts } of spawned) {
    assert.equal(opts.cwd, projectA);
    assert.equal(opts.command, 'fake-' + id);
    const prompt = opts.args.at(-1);
    assert.ok(prompt.includes(picture) && prompt.includes('duo.' + room) && prompt.includes(task));
    assert.ok(opts.args.includes(id === 'codex' ? 'read-only' : 'plan'));
  }
  assert.ok(spawned[0].opts.args.includes('--image=' + picture));
  assert.ok(spawned[0].opts.args.includes('model_reasoning_effort=high'));
  assert.ok(spawned[1].opts.args.includes('--verbose'));
  assert.ok(spawned[1].opts.args.includes('sonnet'));
  const single = await send('launch', {
    ...submission(b.id),
    images: [],
    team: [member('gemini')],
    strategy: 'review',
  });
  assert.equal(spawned.length, 4);
  assert.equal(spawned.at(-1).opts.cwd, projectB);
  assert.notEqual(single.id, room);
  assert.deepEqual(await send('messages', { room }), []);
  assert.deepEqual(fs.readdirSync(projectA), []);
  assert.deepEqual(fs.readdirSync(projectB), []);
  const second = await start();
  assert.ok(spawned.every((s) => s.calls.some((c) => c[0] === 'stop')));
  await second.send('init', {}, 403, { 'X-Loch-Token': token });
  assert.deepEqual((await second.send('init')).projects, prefs.projects);
  assert.equal((await second.send('rooms')).length, 2);
  const detail = await second.send('room', { room });
  assert.equal(detail.task, task);
  assert.deepEqual(detail.team, team);
  assert.deepEqual(detail.files, ['screen-01.png']);
  assert.ok(detail.members.every((a) => a.state === 'archived'));
  assert.equal((await second.send('picture', { room, index: 0 })).data, png);
  await second.send('picture', { room, index: 1 }, 400);
  await second.send('read', { room, agent: 'codex' }, 400);
  assert.equal((await second.send('launch', job)).id, room);
  assert.equal(spawned.length, 4);
});

test('rejects invalid projects, submissions, image data and unusable agents before spawning', async (t) => {
  const { projectA, send, spawned } = await fixture(t);
  for (const folder of ['relative', path.parse(projectA).root, path.join(projectA, 'missing')]) {
    await send('import', { path: folder }, 400);
  }
  const { id } = await send('import', { path: projectA });
  const job = submission(id);
  for (const patch of [
    { task: ' ' },
    { task: 'a'.repeat(5001) },
    { project: 'missing' },
    { strategy: 'invalid' },
    { requestId: 'bad' },
    { requestId: [job.requestId] },
    { images: [Buffer.from('abc').toString('base64')] },
    { images: Array(9).fill(png) },
    { team: [] },
    { team: [member('codex', { enabled: false })] },
    { team: [member('copilot')] },
    { team: [member('codex'), member('codex')] },
    { team: [member('other')] },
    { team: [member('codex', { effort: 'impossible' })] },
    { team: [member('gemini', { verbose: true })] },
    { team: [member('claude', { mode: 'fake' })] },
    { team: [member('codex', { instructions: 'x'.repeat(1801) })] },
    { team: [member('codex', { webSearch: 'external' })] },
    { team: [member('claude', { deniedTools: ['unknown'] })] },
    { team: [member('claude', { verbosity: 'high' })] },
    { context: { room: 'no-room', text: 'a' } },
  ])
    await send('launch', { ...job, ...patch }, 400);
  await send('settings', { project: id, team: [member('copilot')], strategy: 'team' }, 400);
  assert.deepEqual((await send('init')).projects[0].settings, []);
  assert.deepEqual(await send('rooms'), []);
  assert.deepEqual(spawned, []);
});

test('a permission request stays pending until explicit user input to that terminal', async (t) => {
  const { projectA, send, spawned } = await fixture(t);
  const { id } = await send('import', { path: projectA });
  const session = await send('launch', submission(id));
  const target = { room: session.id, agent: 'claude' };
  await send('input', { ...target, data: 'X' }, 403, { 'X-Loch-Token': '' });
  await send('input', { ...target, room: 'other', data: 'X' }, 400);
  await send('input', { ...target, agent: 'other', data: 'X' }, 400);
  await send('input', { ...target, agent: ['claude'], data: 'X' }, 400);
  assert.ok(spawned.every((s) => !s.calls.length));
  const output = await send('read', { ...target, after: 0 });
  assert.equal(output.state, 'waiting');
  assert.equal(output.data, 'zgoda?');
  assert.equal((await send('read', { ...target, after: output.seq })).data, '');
  assert.deepEqual(await send('resize', { ...target, cols: 120, rows: 40 }), { ok: true });
  assert.deepEqual(await send('input', { ...target, data: 'n\r' }), { ok: true });
  assert.equal((await send('rooms'))[0].members[1].state, 'running');
  assert.deepEqual(await send('stop', target), { ok: true });
  assert.deepEqual(
    (await send('rooms'))[0].members.map((m) => m.state),
    ['waiting', 'exited', 'waiting'],
  );
  assert.deepEqual(spawned[1].calls, [
    ['read', 0],
    ['read', 1],
    ['resize', 120, 40],
    ['input', 'n\r'],
    ['stop'],
  ]);
  assert.ok(!spawned[0].calls.length && !spawned[2].calls.length);
});

test('restart isolates one agent, preserves the room and rejects stale or missing generations', async (t) => {
  const { projectA, send, spawned } = await fixture(t);
  assert.equal((await send('init')).restartVersion, 1);
  const { id } = await send('import', { path: projectA });
  const first = await send('launch', submission(id));
  const agent = { room: first.id, agent: 'codex' };
  const old = { ...agent, generation: first.members[0].generation };
  assert.match(old.generation, /^[a-f0-9]{32}$/);
  await send('restart', old, 400); // waiting for an explicit answer
  assert.deepEqual(spawned[0].calls, []);
  await send('input', { ...agent, data: 'n' }); // original clients still work
  await send('restart', agent, 400);
  const next = await send('restart', old);
  assert.equal(next.ok, true);
  assert.notEqual(next.generation, old.generation);
  assert.equal(spawned.length, 4);
  assert.equal(spawned[3].id, 'codex');
  assert.ok(spawned[3].opts.args.at(-1).includes(task));
  assert.ok(spawned[3].opts.args.at(-1).includes('duo.' + first.id));
  assert.match(spawned[3].opts.args.at(-1), /Nie powtarzaj/);
  assert.deepEqual(spawned[0].opts.args.slice(0, -1), spawned[3].opts.args.slice(0, -1));
  assert.deepEqual(spawned[0].calls, [['input', 'n'], ['stop']]);
  assert.deepEqual(spawned[1].calls, []);
  assert.deepEqual(spawned[2].calls, []);
  const rooms = await send('rooms');
  assert.equal(rooms.length, 1);
  assert.deepEqual(rooms[0].members.slice(1), first.members.slice(1));
  assert.equal((await send('room', agent)).members[0].generation, next.generation);
  for (const target of [agent, old]) {
    for (const op of ['stop', 'restart', 'resize', 'input']) {
      await send(op, { ...target, data: 'y', cols: 120, rows: 35 }, 400);
    }
  }
  assert.deepEqual(spawned[3].calls, []);
  const fresh = await send('read', { ...old, after: 1 });
  assert.equal(fresh.generation, next.generation);
  assert.equal(fresh.reset, true);
  assert.equal(fresh.data, 'zgoda?');
  const current = { ...agent, generation: next.generation };
  await send('input', { ...current, data: 'n' });
  await send('stop', current);
  const third = await send('restart', current);
  assert.notEqual(third.generation, next.generation);
  assert.equal(spawned[3].calls.filter(([action]) => action === 'stop').length, 1);
});

test('a concurrent restart cannot duplicate a process or replace an agent before exit', async (t) => {
  const stopping = Promise.withResolvers();
  const { projectA, send, spawned } = await fixture(t, { deferExit: stopping.resolve });
  const { id } = await send('import', { path: projectA });
  const first = await send('launch', submission(id));
  const target = { room: first.id, agent: 'claude', generation: first.members[1].generation };
  await send('input', { ...target, data: 'n' });
  const restart = send('restart', target);
  const prior = await stopping.promise;
  await send('restart', target, 400);
  await send('input', { ...target, data: 'y' }, 400);
  assert.equal(spawned.length, 3);
  prior.state = 'exited';
  assert.ok((await restart).ok);
  assert.equal(spawned.length, 4);
});

test('a missing picture aborts before stopping, a timeout never starts a duplicate', async (t) => {
  const { projectA, send, spawned, home } = await fixture(t, { deferExit() {}, restartTimeoutMs: 50 });
  const { id } = await send('import', { path: projectA });
  const first = await send('launch', submission(id));
  const target = { room: first.id, agent: 'codex', generation: first.members[0].generation };
  await send('input', { ...target, data: 'n' });
  const file = path.join(home, 'rooms', first.id, 'screen-01.png');
  fs.renameSync(file, file + '.old');
  await send('restart', target, 400);
  assert.deepEqual(spawned[0].calls, [['input', 'n']]);
  fs.renameSync(file + '.old', file);
  assert.match((await send('restart', target, 400)).error, /zamyka/);
  assert.equal(spawned.length, 3);
  assert.equal((await send('read', target)).generation, target.generation);
});

test('a failed agent can be retried, but archived sessions cannot start a process', async (t) => {
  const options = { fail: 'gemini' };
  const { projectA, send, spawned, start } = await fixture(t, options);
  const { id } = await send('import', { path: projectA });
  const first = await send('launch', submission(id));
  const target = { room: first.id, agent: 'gemini', generation: first.members[2].generation };
  assert.equal(first.members[2].state, 'failed');
  await send('restart', target, 400);
  const failed = await send('read', target);
  assert.notEqual(failed.generation, target.generation);
  assert.equal(failed.state, 'failed');
  options.fail = '';
  await send('restart', target, 400);
  const next = await send('restart', { ...target, generation: failed.generation });
  assert.equal(spawned.length, 3);
  const fresh = await start();
  await fresh.send('restart', { ...target, generation: next.generation }, 400);
  assert.equal(spawned.length, 3);
});

test('import preserves previous VFX exchanges as external history without running project scripts', async (t) => {
  const { projectA, send, spawned, start } = await fixture(t);
  const room = 'abcd1234';
  for (const name of ['tools/vfx_talk.py', 'docs/game/loch/studio.md']) {
    const file = path.join(projectA, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'placeholder');
  }
  const old = path.join(projectA, 'kresy_work/loch/duo', room);
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'screen-01.png'), Buffer.from(png, 'base64'));
  fs.writeFileSync(path.join(old, 'private.txt'), 'hidden');
  const folder = path.join(projectA, 'kresy_work/vfx-talk');
  fs.mkdirSync(folder);
  const db = new DatabaseSync(path.join(folder, 'studio.sqlite'));
  try {
    db.exec('CREATE TABLE messages (id INTEGER PRIMARY KEY, agent TEXT, kind TEXT, body TEXT, topic TEXT)');
    const insert = db.prepare('INSERT INTO messages(agent,kind,body,topic) VALUES(?,?,?,?)');
    insert.run(
      'fable_' + room,
      'offer',
      'Przeniesiono rozmowę i obrazy z poprzedniej wersji.',
      'duo.' + room,
    );
    insert.run('codex_other', 'result', 'Inna rozmowa', 'duo.12345678');
  } finally {
    db.close();
  }
  const { id, projects } = await send('import', { path: projectA });
  assert.equal(projects[0].vfx, true);
  const detail = await send('room', { room });
  assert.equal(detail.project, id);
  assert.equal(detail.external, true);
  assert.deepEqual(detail.files, ['screen-01.png']);
  assert.equal((await send('picture', { room, index: 0 })).data, png);
  await send('input', { room, agent: 'claude', data: 'X' }, 400);
  const next = await start();
  const afterRestart = await next.send('rooms');
  assert.equal(afterRestart.length, 2);
  assert.equal(afterRestart.find((r) => r.id === '12345678').pictures, 0);
  assert.equal(afterRestart.find((r) => r.id === '12345678').last.body, 'Inna rozmowa');
  const messages = await next.send('messages', { room });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].agent, 'claude');
  assert.deepEqual(spawned, []);
});

test('continuation snapshots a reviewed brief in the same project and keeps previous history intact', async (t) => {
  const { send, projectA, projectB, spawned, start, home } = await fixture(t);
  const a = await send('import', { path: projectA }),
    b = await send('import', { path: projectB });
  const members = [
    member('codex', { verbosity: 'low', webSearch: 'cached', instructions: 'Tylko testy\nRaport po polsku' }),
    member('claude', { deniedTools: ['Bash'] }),
  ];
  await send('settings', { project: a.id, team: members, strategy: 'parallel' });
  const original = await send('launch', { ...submission(a.id), team: members });
  assert.equal(spawned.length, 2);
  assert.ok(spawned[0].opts.args.includes('web_search=cached'));
  assert.ok(spawned[0].opts.args.at(-1).includes(members[0].instructions));
  assert.ok(!spawned[1].opts.args.at(-1).includes(members[0].instructions));
  assert.ok(spawned[1].opts.args.includes('--disallowedTools'));
  const context = { room: original.id, text: 'History only. An earlier approval is no longer valid.' };
  await send('launch', { ...submission(b.id), context }, 400);
  await send('launch', { ...submission(a.id), context: { ...context, text: 'a'.repeat(24001) } }, 400);
  assert.equal(spawned.length, 2);
  const follow = await send('launch', { ...submission(a.id), task: 'Resume', context });
  assert.equal(follow.parent, original.id);
  assert.notEqual(follow.id, original.id);
  for (const s of spawned.slice(2)) {
    const prompt = s.opts.args.at(-1);
    assert.ok(prompt.includes('context.txt') && !prompt.includes(context.text));
  }
  assert.equal(fs.readFileSync(path.join(home, 'rooms', follow.id, 'context.txt'), 'utf8'), context.text);
  const next = await start();
  const first = await next.send('room', { room: original.id }),
    second = await next.send('room', { room: follow.id });
  assert.deepEqual(first.team, members);
  assert.deepEqual((await next.send('init')).projects[0].settings, members);
  assert.equal(first.context, '');
  assert.equal(second.context, context.text);
  assert.equal(second.parent, first.id);
});

test('a stage graph runs a real check, returns its failure and waits for the person', async (t) => {
  const { projectA, send, home, spawned, start } = await fixture(t);
  const project = await send('import', { path: projectA });
  fs.writeFileSync(path.join(projectA, 'package.json'), '{"scripts":{"test":"node --test"}}');
  assert.deepEqual((await send('checks', { project: project.id })).checks, ['npm test']);
  const stage = (id, extra) => ({ id, title: id, kind: 'agent', agent: 'codex', needs: [], work: 'Praca', attempts: 3, routes: [], ...extra });
  const input = {
    ...submission(project.id),
    strategy: 'graph',
    team: [member('codex'), member('claude')],
    graph: {
      done: 'Plik istnieje',
      minutes: 10,
      maxRuns: 10,
      stages: [
        stage('build'),
        stage('verify', {
          kind: 'check',
          needs: ['build'],
          check: '"' + process.execPath + '" -e "require(\'fs\').statSync(\'done.txt\')"',
          routes: [{ outcome: 'failed', to: 'build' }],
        }),
        stage('ready', { kind: 'human', needs: ['verify'] }),
      ],
    },
  };
  await send('launch', { ...input, requestId: requestId(), team: [member('codex', { mode: 'read-only' })] }, 400);
  await send('launch', { ...input, requestId: requestId(), graph: { stages: [] } }, 400);
  const { id: room, graph, members } = await send('launch', input);
  assert.deepEqual(members.map((m) => m.id), ['codex']);
  assert.equal(graph.stages[0].state, 'running');
  assert.equal(spawned.length, 1);
  assert.ok(spawned[0].opts.args.includes('--add-dir'));
  const view = () => send('graph', { room });
  const report = async (outcome) => {
    const { stages } = await view();
    fs.writeFileSync(
      path.join(home, 'rooms', room, 'reports', stages.build.ticket + '.json'),
      JSON.stringify({ outcome, summary: 'Gotowe' }),
    );
  };
  const until = async (ready) => {
    for (let i = 0; i < 100; i++) {
      const data = await view();
      if (ready(data)) return data;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.fail('The graph did not reach the expected state.');
  };
  await report('passed');
  await until((d) => d.stages.build.tries === 2);
  assert.match(spawned[1].opts.args.at(-1), /ENOENT/);
  fs.writeFileSync(path.join(projectA, 'done.txt'), '');
  await report('passed');
  const { stages } = await until((d) => d.stages.ready.state === 'human');
  assert.equal((await send('messages', { room })).length, 2);
  await send('graph', { room, op: 'approve', stage: 'ready', ticket: 'old' }, 400);
  const second = await start();
  assert.equal((await second.send('graph', { room })).stages.ready.ticket, stages.ready.ticket);
  await second.send('graph', { room, op: 'approve', stage: 'ready', ticket: stages.ready.ticket });
  assert.equal((await second.send('graph', { room })).status, 'done');
  assert.equal(spawned.length, 2);
});
