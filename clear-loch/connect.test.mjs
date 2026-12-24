import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { request } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { makeApp } from './server.mjs';
import { Accounts } from './accounts.mjs';
import { Friends, seal, unseal, readStatus } from './friends.mjs';
import { Phone, isPrivate } from './phone.mjs';
import { buildCommand, resolvePower } from './providers.mjs';
import { settings } from './projects.mjs';
import { GraphRun, validateGraph } from './graph.mjs';
import { TerminalSession } from './terminals.mjs';

function temp(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'loch-connect-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const provider = (id, extra = {}) => ({
  id, name: id, cli: id, available: true, command: 'fake-' + id, args: [], models: ['haiku', 'opus'],
  modes: [{ id: '' }, { id: 'read-only' }], efforts: ['low', 'high', 'max'], effortByModel: {}, verbose: true, ...extra,
});
const member = (id, extra = {}) => ({ id, enabled: true, role: '', mode: '', model: '', effort: '', verbose: false, ...extra });
const root = path.parse(process.cwd()).root;
const folder = path.join(root, 'home', 'me');

test('whole-computer access adds folders and keeps the sandbox and prompts of the CLI', () => {
  for (const [id, flag] of [['codex', '--add-dir'], ['claude', '--add-dir'], ['copilot', '--add-dir'], ['gemini', '--include-directories']]) {
    const command = (s) => buildCommand(provider(id), member(id, s), 'x', [], '', [folder]).args;
    assert.ok(!command({}).includes(folder), id + ' stays in the project by default');
    const wide = command({ access: 'computer' });
    assert.equal(wide[wide.indexOf(flag) + 1], folder);
    assert.ok(!wide.some((a) => /danger|bypass|yolo|skip-permissions/i.test(a)));
  }
  assert.ok(!buildCommand(provider('codex'), member('codex', { access: 'computer', mode: 'read-only' }), 'x', [], '', [folder]).args.includes('--add-dir'));
  const agy = provider('gemini', { cli: 'agy' });
  assert.throws(() => settings([member('gemini', { access: 'computer' })], [agy]), /całego komputera/);
  assert.throws(() => settings([member('codex', { access: 'root' })], [provider('codex')]), /całego komputera/);
});

test('automatic power uses the strongest supported level and steps down only for small work', () => {
  const claude = provider('claude', { effortByModel: { opus: ['low', 'high'], haiku: ['low'] } });
  assert.deepEqual(resolvePower(claude, { model: 'opus', effort: 'auto' }), { model: 'opus', effort: 'high' });
  assert.deepEqual(resolvePower(claude, { model: 'opus', effort: 'auto', light: true }), { model: 'haiku', effort: 'low' });
  assert.deepEqual(resolvePower(claude, { model: 'opus', effort: 'high', light: true }), { model: 'opus', effort: 'high' });
  const codex = provider('codex', { efforts: ['low', 'xhigh', 'ultra'] });
  assert.equal(resolvePower(codex, { effort: 'auto' }).effort, 'xhigh');
  assert.equal(resolvePower(provider('gemini', { efforts: [] }), { effort: 'auto' }).effort, '');
});

test('a stage marked small runs light once and every retry returns to full power', (t) => {
  const directory = temp(t);
  const team = [member('codex', { effort: 'auto' }), member('claude', { effort: 'auto' })];
  const stage = (id, needs, extra) => ({ id, kind: 'agent', title: id, needs, work: 'w', attempts: 3, routes: [], agent: 'codex', check: '', ...extra });
  const graph = validateGraph({
    done: '', minutes: 60, maxRuns: 20,
    stages: [
      stage('plan', []),
      stage('rename', ['plan'], { check: 'verify' }),
      stage('review', ['rename'], { agent: 'claude', power: 'max' }),
    ],
  }, team);
  assert.throws(() => validateGraph({ ...graph, stages: [{ ...graph.stages[0], power: 'turbo' }] }, team), /moc/);
  const opened = [];
  let result = 1;
  const states = {};
  const run = new GraphRun({
    directory, cwd: directory, graph, room: { team, task: 't' }, lang: 'pl', context: '', images: [], fresh: true,
    terminal: (a) => states[a] || 'exited', stop: (a) => (states[a] = 'exited'), tell: () => true, post() {},
    adaptive: () => true,
    check: (command, cwd, done) => (done({ code: result, output: 'boom' }), () => {}),
    open: (agent, prompt, reports, light) => (opened.push({ agent, prompt, light }), (states[agent] = 'running')),
  });
  const report = (id, value) => {
    fs.writeFileSync(path.join(run.reports, run.state.stages[id].ticket + '.json'), JSON.stringify(value));
    run.tick();
    run.tick();
  };
  run.tick();
  assert.equal(opened[0].light, false);
  assert.match(opened[0].prompt, /rename \(rename\)/);
  report('plan', { outcome: 'passed', summary: 's', light: ['rename', 'review'] });
  assert.equal(opened[1].light, true);
  assert.equal(run.state.stages.rename.power, 'light');
  assert.doesNotMatch(opened[1].prompt, /"light"/, 'a stage cannot lower its own review');
  report('rename', { outcome: 'passed', summary: 's', light: ['review'] });
  assert.equal(opened[2].light, false, 'the failed check returns at full power');
  result = 0;
  report('rename', { outcome: 'passed', summary: 's' });
  assert.deepEqual([opened[3].agent, opened[3].light], ['claude', false]);
  run.close();
});

test('an account is a separate folder without inherited keys', async (t) => {
  const accounts = new Accounts(temp(t));
  assert.throws(() => accounts.add('gemini', 'x'), /osobnych kont/);
  assert.throws(() => accounts.add('codex', ' '), /nazwę/);
  const a = accounts.add('codex', 'Prywatne'),
    b = accounts.add('claude', 'Prywatne');
  assert.throws(() => accounts.add('codex', 'Prywatne'), /istnieje/);
  assert.notEqual(accounts.env(a.id).CODEX_HOME, undefined);
  assert.ok(fs.statSync(accounts.env(a.id).CODEX_HOME).isDirectory(), 'Codex needs an existing folder');
  assert.ok('OPENAI_API_KEY' in accounts.env(a.id) && accounts.env(a.id).OPENAI_API_KEY === undefined);
  assert.ok('ANTHROPIC_API_KEY' in accounts.env(b.id));
  assert.deepEqual(accounts.env(''), {});
  const providers = [provider('codex'), provider('claude')];
  assert.equal(settings([member('codex2', { account: a.id })], providers, accounts.list)[0].account, a.id);
  assert.throws(() => settings([member('codex', { account: b.id })], providers, accounts.list), /konto/i);
  const node = provider('codex', { command: process.execPath, args: ['-e', 'process.exit(process.env.CODEX_HOME.endsWith("' + a.id + '") ? 0 : 3)', '--'] });
  assert.equal(await accounts.run(a.id, 'status', node), 'in');
  const kept = accounts.env(a.id).CODEX_HOME;
  accounts.remove(a.id);
  assert.ok(!fs.existsSync(kept));
  assert.throws(() => accounts.env(a.id), /usunięto/);
});

test('the terminal receives the account folder and loses the inherited key', async (t) => {
  process.env.LOCH_TEST_KEY = 'inherited';
  t.after(() => delete process.env.LOCH_TEST_KEY);
  const session = new TerminalSession({
    command: process.execPath, args: ['-p', '[process.env.LOCH_TEST_KEY, process.env.CODEX_HOME].join("|")'],
    env: { LOCH_TEST_KEY: undefined, CODEX_HOME: 'account-folder' },
  });
  for (let i = 0; i < 200 && session.summary().state !== 'exited'; i++) await new Promise((r) => setTimeout(r, 25));
  assert.match(session.read().data, /^\|account-folder/m);
});

function gists() {
  const store = new Map();
  const calls = [];
  let n = 0;
  return {
    store, calls,
    async api(method, url, input) {
      calls.push([method, url]);
      const id = url.split('/')[1];
      if (method === 'POST') {
        assert.equal(input.public, false);
        const made = String(++n).padStart(32, 'a');
        store.set(made, structuredClone(input.files));
        return { id: made };
      }
      if (!store.has(id)) throw new RangeError('Ten kod już nie działa. Poproś o nowy.');
      if (method === 'DELETE') return store.delete(id), {};
      if (method === 'PATCH') store.set(id, structuredClone(input.files));
      return { files: store.get(id) };
    },
  };
}

test('friends see encrypted status only while the code is valid', async (t) => {
  const hub = gists();
  let now = 1e12;
  const work = [{ since: 1e12 - 5000, agents: [{ id: 'codex', state: 'working' }], project: 'Harbor', title: 'Offline <b>', stage: 'Build' }];
  const make = (name, snapshot) => new Friends({ home: temp(t), snapshot, api: hub.api, now: () => now });
  const ania = make('Ania', () => work),
    piotr = make('Piotr', () => []);
  assert.equal(ania.view().code, '');
  await ania.tick();
  assert.equal(hub.calls.length, 0, 'nothing leaves the computer before the person turns it on');
  const { code } = await ania.act({ op: 'share', name: 'Ania' });
  const stored = JSON.stringify([...hub.store.values()]);
  assert.doesNotMatch(stored, /Harbor|Ania|Offline/);
  assert.ok(!stored.includes(code.split('.')[2]));
  await assert.rejects(ania.act({ op: 'add', code }), /własny/);
  await assert.rejects(piotr.act({ op: 'add', code: 'LOCH1.x.y' }), /kod znajomego/);
  const wrong = code.slice(0, -4) + (code.endsWith('AAAA') ? 'BBBA' : 'AAAA');
  await assert.rejects(piotr.act({ op: 'add', code: wrong }), /odczytać/);
  const view = await piotr.act({ op: 'add', code });
  assert.equal(view.friends[0].name, 'Ania');
  assert.equal(view.friends[0].status.work[0].title, 'Offline <b>');
  assert.ok(!JSON.stringify(view).includes(code.split('.')[2]), 'the key of a friend stays on the server');

  const before = hub.calls.length;
  await ania.tick();
  assert.equal(hub.calls.length, before, 'no change, no request');
  work[0].agents[0].state = 'waiting';
  now += 30000;
  await ania.tick();
  assert.equal(hub.calls.length, before, 'at most one update a minute');
  now += 31000;
  await ania.tick();
  await piotr.tick();
  assert.equal(piotr.view().friends[0].status.work[0].agents[0].state, 'waiting');

  await ania.act({ op: 'hide' });
  now += 61000;
  await piotr.tick();
  assert.equal(piotr.view().friends[0].status.off, true);
  await ania.act({ op: 'share', name: 'Ania' });
  const renewed = await ania.act({ op: 'renew' });
  assert.notEqual(renewed.code, code);
  now += 61000;
  await piotr.tick();
  assert.match(piotr.view().friends[0].problem, /nie działa/);
});

test('a status opens only with its key and gist, and keeps known fields', () => {
  const key = randomBytes(32),
    content = seal({ at: 5 }, key, 'a'.repeat(32));
  assert.deepEqual(unseal(content, key, 'a'.repeat(32)), { at: 5 });
  assert.throws(() => unseal(content, key, 'b'.repeat(32)));
  assert.throws(() => unseal(content, randomBytes(32), 'a'.repeat(32)));
  const short = JSON.parse(content);
  short.tag = Buffer.from(short.tag, 'base64').subarray(0, 4).toString('base64');
  assert.throws(() => unseal(JSON.stringify(short), key, 'a'.repeat(32)));
  const read = readStatus({
    at: 1e15, name: 'x'.repeat(99) + '\u202e', extra: 1,
    work: [{ title: 'a\nb', agents: [{ id: 'codex', state: 'working' }, { id: '../x', state: 'working' }, { id: 'claude', state: 'root' }] }, null],
  }, 100);
  assert.equal(read.at, 100);
  assert.equal(read.name.length, 40);
  assert.equal(read.extra, undefined);
  assert.deepEqual(read.work[0].agents, [{ id: 'codex', state: 'working' }]);
  assert.equal(read.work[0].title, 'a b');
  assert.throws(() => readStatus({ at: 'x' }));
});

test('only private home addresses are offered', () => {
  for (const ip of ['192.168.1.4', '10.0.0.2', '172.20.1.1']) assert.ok(isPrivate(ip));
  for (const ip of ['8.8.8.8', '172.32.0.1', '169.254.1.1', '100.64.0.1']) assert.ok(!isPrivate(ip));
});

test('a pairing code works once, expires and stops after five guesses', async (t) => {
  let now = 1e12;
  const phone = new Phone({ home: temp(t), port: () => 1, now: () => now, addresses: async () => [{ name: 'lo', ip: '127.0.0.1' }], open: () => fakeServer() });
  await assert.rejects(phone.act({ op: 'code' }), /włącz/);
  await phone.act({ op: 'on' });
  const wrong = (code) => (code === '00000000' ? '11111111' : '00000000');
  let { code } = await phone.act({ op: 'code' });
  for (let i = 0; i < 5; i++) assert.throws(() => phone.pair({ code: wrong(code) }), /Zły kod/);
  assert.throws(() => phone.pair({ code }), /wygasł/);
  ({ code } = await phone.act({ op: 'code' }));
  now += 5 * 60000 + 1;
  assert.throws(() => phone.pair({ code }), /wygasł/);
  ({ code } = await phone.act({ op: 'code' }));
  const cookie = phone.pair({ code, name: '<b>iPhone</b>' });
  assert.match(cookie, /HttpOnly; SameSite=Strict/);
  assert.throws(() => phone.pair({ code }), /wygasł/);
  const secret = /=([a-f0-9]{64});/.exec(cookie)[1];
  assert.ok(!fs.readFileSync(phone.file, 'utf8').includes(secret));
  const req = { headers: { cookie: 'a=b; loch_device=' + secret } };
  assert.equal(phone.device(req).name, 'biPhoneb');
  assert.equal(phone.device({ headers: { cookie: 'loch_device=' + 'a'.repeat(64) } }), undefined);
  const paired = now;
  now += 181 * 24 * 3600000;
  assert.equal(phone.device(req), undefined, 'an old pairing ends on the server too');
  now = paired;
  await phone.act({ op: 'remove', id: phone.data.devices[0].id });
  assert.equal(phone.device(req), undefined);
  await phone.act({ op: 'off' });
});
function fakeServer() {
  return { once() {}, on() {}, listen: (p, ip, ready) => ready(), close: (done) => done(), closeAllConnections() {} };
}

function call(host, port, method, url, headers = {}, data) {
  const body = data === undefined ? '' : JSON.stringify(data);
  return new Promise((resolve, reject) => {
    const req = request({ hostname: host, port, method, path: url, headers: { ...(body && { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }), ...headers } }, (res) => {
      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, raw }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

// 127.0.0.2 stands in for the home network. macOS has no such address by default.
test('a phone gets nothing before pairing and cannot change who has access', { skip: process.platform === 'darwin' }, async (t) => {
  const home = temp(t),
    spawned = [];
  const hub = gists();
  const server = await makeApp({
    home, testing: true, github: hub.api, load: async () => [provider('codex'), provider('claude')],
    addresses: async () => [{ name: 'wifi', ip: '127.0.0.2' }],
    spawn: (opts) => {
      spawned.push(opts);
      let state = 'running';
      return { summary: () => ({ state, exitCode: null }), read: () => ({ data: 'login', seq: 1, reset: false }), write: () => true, resize: () => true, stop: () => ((state = 'exited'), true) };
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((done) => server.close(done)));
  const { port } = server.address();
  const token = (await call('127.0.0.1', port, 'GET', '/')).raw.match(/[a-f0-9]{64}/)[0];
  const local = async (name, data = {}, status = 200) => {
    const r = await call('127.0.0.1', port, 'POST', '/api/' + name, { Origin: 'http://127.0.0.1:' + port, 'X-Loch-Token': token }, data);
    assert.equal(r.status, status, r.raw);
    return JSON.parse(r.raw);
  };
  assert.equal((await local('phone')).enabled, false);
  await assert.rejects(call('127.0.0.2', port, 'GET', '/'), 'closed until the person turns it on');
  await local('phone', { op: 'on' });
  const view = await local('phone', { op: 'code' });
  assert.equal(view.url, `http://127.0.0.2:${port}/`);
  assert.match(view.qr, /<svg/);

  const lan = (method, url, headers, data) => call('127.0.0.2', port, method, url, headers, data);
  const page = await lan('GET', '/');
  assert.equal(page.status, 200);
  assert.ok(!page.raw.includes(token) && !/name="session"/.test(page.raw));
  for (const url of ['/app.js', '/health', '/icons/x.svg']) assert.equal((await lan('GET', url)).status, 403, url);
  const origin = `http://127.0.0.2:${port}`;
  const auth = { Origin: origin, 'X-Loch-Token': token };
  assert.equal((await lan('POST', '/api/init', auth, {})).status, 403, 'the token alone is not enough');
  assert.equal((await lan('GET', '/', { Host: 'evil.example:' + port })).status, 403);
  assert.equal((await lan('POST', '/api/pair', { Origin: 'http://evil.example' }, { code: view.code })).status, 403);
  assert.equal((await lan('POST', '/api/pair', { Origin: origin }, { code: view.code === '12345678' ? '87654321' : '12345678' })).status, 400);
  const paired = await lan('POST', '/api/pair', { Origin: origin }, { code: view.code, name: 'iPhone' });
  assert.equal(paired.status, 200, paired.raw);
  const cookie = paired.headers['set-cookie'][0].split(';')[0];
  assert.ok((await lan('GET', '/', { Cookie: cookie })).raw.includes(token));
  assert.equal((await lan('POST', '/api/init', { Origin: origin, Cookie: cookie }, {})).status, 403, 'the cookie alone is not enough');
  const init = JSON.parse((await lan('POST', '/api/init', { ...auth, Cookie: cookie }, {})).raw);
  assert.equal(init.device, 'iPhone');
  for (const name of ['phone', 'accounts', 'signin', 'pick', 'folders', 'import'])
    assert.equal((await lan('POST', '/api/' + name, { ...auth, Cookie: cookie }, {})).status, 400, name);
  await local('friends', { op: 'share', name: 'Ja' });
  assert.match((await local('friends')).code, /^LOCH1\./);
  const friends = JSON.parse((await lan('POST', '/api/friends', { ...auth, Cookie: cookie }, {})).raw);
  assert.equal(friends.code, '');
  assert.equal((await lan('POST', '/api/friends', { ...auth, Cookie: cookie }, { op: 'hide' })).status, 400);

  // An account reaches the terminal, the status names no project by default and a used account stays.
  const { id } = await local('accounts', { op: 'add', provider: 'codex', name: 'Drugie' });
  await local('signin', { op: 'start', id });
  assert.deepEqual(spawned[0].args, ['login']);
  assert.match(spawned[0].env.CODEX_HOME, new RegExp(id));
  assert.equal((await local('signin', { op: 'read', id, after: 0 })).data, 'login');
  await local('signin', { op: 'stop', id });
  const where = path.join(home, 'project');
  fs.mkdirSync(where);
  const project = (await local('import', { path: where, name: 'Tajny' })).id;
  await local('launch', {
    requestId: randomBytes(16).toString('hex'), project, strategy: 'team', task: 'Sekretne zadanie',
    team: [member('codex', { account: id, access: 'computer', effort: 'auto' })],
  });
  const started = spawned.at(-1);
  assert.match(started.env.CODEX_HOME, new RegExp(id));
  assert.ok(started.args.includes('--add-dir') && started.args.includes('model_reasoning_effort=max'));
  assert.doesNotMatch(JSON.stringify((await local('friends')).mine), /Tajny|Sekretne/);
  assert.equal((await local('friends')).mine.work[0].agents[0].id, 'codex');
  const named = await local('friends', { op: 'projects', projects: [project] });
  assert.equal(named.mine.work[0].project, 'Tajny');
  await local('accounts', { op: 'remove', id }, 400);

  const devices = (await local('phone')).devices;
  await local('phone', { op: 'remove', id: devices[0].id });
  assert.equal((await lan('POST', '/api/init', { ...auth, Cookie: cookie }, {})).status, 403);
  await local('phone', { op: 'off' });
  await assert.rejects(lan('GET', '/'));
});
