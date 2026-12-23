import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GraphRun, validateGraph, runCheck, signature, suggestChecks } from './graph.mjs';
import { buildCommand } from './providers.mjs';

const team = ['codex', 'claude'].map((id) => ({ id, role: 'Rola ' + id }));
const stage = (id, extra = {}) => ({
  id,
  title: id.toUpperCase(),
  kind: 'agent',
  agent: 'codex',
  needs: [],
  work: 'Zrób ' + id,
  check: '',
  attempts: 3,
  routes: [],
  ...extra,
});
const graph = (stages, extra = {}) => ({ done: 'Eksport ma nagłówki', minutes: 60, maxRuns: 20, stages, ...extra });
// reproduce → patch → verify (command) → review → ready (person), with one parallel research branch.
const repair = () =>
  graph([
    stage('reproduce'),
    stage('research', { agent: 'claude' }),
    stage('patch', { needs: ['reproduce', 'research'], routes: [{ outcome: 'missing_input', to: 'reproduce' }] }),
    stage('verify', {
      kind: 'check',
      needs: ['patch'],
      check: 'npm test',
      routes: [{ outcome: 'failed', to: 'patch' }],
    }),
    stage('ready', { kind: 'human', needs: ['verify'], routes: [{ outcome: 'failed', to: 'patch' }] }),
  ]);

function harness(t, input = repair(), options = {}) {
  const directory = options.directory || fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'graph-loch-'));
  if (!options.directory) t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const h = { directory, now: 1000, opened: [], stopped: [], told: [], posts: [], checks: [], alive: new Map() };
  h.make = (fresh) =>
    (h.run = new GraphRun({
      directory,
      cwd: directory,
      graph: validateGraph(input, team),
      room: { team, task: 'Napraw eksport CSV' },
      lang: 'pl',
      fresh,
      now: () => h.now,
      terminal: (agent) => h.alive.get(agent) || 'exited',
      stop: (agent) => (h.stopped.push(agent), h.alive.set(agent, 'exited')),
      open(agent, prompt) {
        if (options.fail) return null;
        h.opened.push({ agent, prompt });
        h.alive.set(agent, 'running');
        return 'generation';
      },
      tell: (agent, note) => (h.told.push(note), true),
      post: (...args) => h.posts.push(args),
      check(command, cwd, done) {
        const item = { command, done, killed: false };
        h.checks.push(item);
        return () => (item.killed = true);
      },
    }));
  h.s = (id) => h.run.state.stages[id];
  h.tick = (ms = 400) => ((h.now += ms), h.run.tick());
  h.report = (id, outcome, summary = 'wynik ' + id) => {
    fs.writeFileSync(path.join(h.run.reports, h.s(id).ticket + '.json'), JSON.stringify({ outcome, summary }));
    h.tick();
  };
  h.make(options.fresh ?? true);
  return h;
}

test('independent stages start together and a join waits for both', (t) => {
  const h = harness(t);
  h.tick();
  assert.deepEqual(h.opened.map((o) => o.agent), ['codex', 'claude']);
  h.report('reproduce', 'passed', 'Brak nagłówka przy zerze wierszy');
  assert.equal(h.s('patch').state, 'waiting');
  h.report('research', 'passed', 'Kolejność kolumn jest umową');
  assert.equal(h.s('patch').state, 'running');
  const { prompt } = h.opened.at(-1);
  for (const part of ['Brak nagłówka przy zerze', 'Kolejność kolumn jest umową', 'Eksport ma nagłówki', 'missing_input'])
    assert.ok(prompt.includes(part), part);
  assert.equal(h.posts.length, 2);
});

test('a failed command returns its output to the right stage and keeps finished work', (t) => {
  const h = harness(t);
  h.tick();
  h.report('reproduce', 'passed');
  h.report('research', 'passed');
  h.report('patch', 'passed');
  assert.equal(h.checks[0].command, 'npm test');
  h.checks[0].done({ code: 1, output: 'AssertionError: expected email,plan (took 31 ms)' });
  assert.deepEqual(['reproduce', 'research', 'patch', 'verify'].map((id) => h.s(id).state), ['passed', 'passed', 'running', 'waiting']);
  assert.match(h.opened.at(-1).prompt, /AssertionError: expected email,plan/);
  assert.doesNotMatch(h.opened.at(-1).prompt, /Ten sam błąd/);
  h.report('patch', 'passed');
  h.checks[1].done({ code: 1, output: 'AssertionError: expected email,plan (took 58 ms)' });
  assert.match(h.opened.at(-1).prompt, /Ten sam błąd powtórzył się/);
  h.report('patch', 'passed');
  h.checks[2].done({ code: 0, output: 'ok' });
  assert.equal(h.s('ready').state, 'human');
  assert.throws(() => h.run.act({ op: 'approve', stage: 'ready', ticket: 'stale' }), RangeError);
  h.run.act({ op: 'approve', stage: 'ready', ticket: h.s('ready').ticket });
  assert.equal(h.run.state.status, 'done');
  assert.equal(h.opened.length, 5);
});

test('attempts are a hard limit until the person allows another one', (t) => {
  const h = harness(t, graph([stage('build', { attempts: 2, check: 'make test' })]));
  h.tick();
  for (const i of [0, 1]) {
    h.report('build', 'passed');
    h.checks[i].done({ code: 2, output: 'broken' });
  }
  h.tick();
  assert.equal(h.opened.length, 2);
  assert.deepEqual([h.run.state.status, h.run.state.reason, h.run.state.at], ['paused', 'attempts', 'build']);
  h.run.act({ op: 'resume', ticket: h.run.state.pause, note: 'Użyj Node 22' });
  assert.equal(h.opened.length, 3);
  assert.match(h.opened[2].prompt, /Użyj Node 22/);
});

test('run and time limits stop the graph', (t) => {
  const h = harness(t, graph([stage('one'), stage('two', { needs: ['one'] })], { maxRuns: 1, minutes: 5 }));
  h.tick();
  h.report('one', 'passed');
  assert.equal(h.run.state.reason, 'runs');
  h.run.act({ op: 'resume', ticket: h.run.state.pause });
  for (let i = 0; i < 70; i++) h.tick(5000);
  assert.equal(h.run.state.reason, 'time');
  assert.equal(h.alive.get('codex'), 'exited');
});

test('unknown outcomes never pass and late reports are ignored', (t) => {
  const h = harness(t);
  h.tick();
  const old = h.s('reproduce').ticket;
  h.report('reproduce', 'approved');
  h.tick(3000);
  assert.equal(h.s('reproduce').state, 'running');
  assert.equal(h.told.length, 1);
  h.tick(3000);
  assert.equal(h.told.length, 1);
  h.run.act({ op: 'back', stage: 'reproduce', note: 'Użyj pustego pliku' });
  fs.writeFileSync(path.join(h.run.reports, old + '.json'), '{"outcome":"passed","summary":"stary"}');
  h.tick();
  assert.equal(h.s('reproduce').state, 'running');
  assert.notEqual(h.s('reproduce').ticket, old);
});

test('blocked, closed and failed agents wait for the person while parallel work finishes', (t) => {
  const h = harness(t);
  h.tick();
  h.report('reproduce', 'blocked', 'Brakuje pliku wejściowego');
  assert.equal(h.run.state.reason, 'blocked');
  h.report('research', 'passed');
  assert.equal(h.s('research').state, 'passed');
  h.run.act({ op: 'resume', ticket: h.run.state.pause, note: 'Plik jest w fixtures/' });
  assert.match(h.opened.at(-1).prompt, /fixtures/);
  h.alive.set('codex', 'exited');
  h.tick();
  assert.equal(h.run.state.reason, 'exited');
  const failed = harness(t, repair(), { fail: true });
  failed.tick();
  assert.equal(failed.run.state.reason, 'start');
});

test('a restart keeps progress, pauses and marks the interrupted stage', (t) => {
  const h = harness(t);
  h.tick();
  h.report('reproduce', 'passed', 'Zapisane');
  h.alive.clear();
  h.make(false);
  h.tick();
  assert.equal(h.run.state.reason, 'interrupted');
  assert.equal(h.s('reproduce').summary, 'Zapisane');
  assert.equal(h.opened.length, 2);
  h.run.act({ op: 'resume', ticket: h.run.state.pause });
  assert.equal(h.opened.length, 3);
  assert.match(h.opened[2].prompt, /został przerwany/);
});

test('missing records never start agents', (t) => {
  const h = harness(t, repair(), { fresh: false });
  h.tick();
  assert.equal(h.opened.length, 0);
});

test('stopping kills running checks and ignores their result', (t) => {
  const h = harness(t, graph([stage('verify', { kind: 'check', check: 'npm test' })]));
  h.tick();
  h.run.act({ op: 'stop' });
  assert.ok(h.checks[0].killed);
  h.checks[0].done({ code: 0, output: '' });
  assert.equal(h.s('verify').state, 'waiting');
  h.run.act({ op: 'resume' });
  assert.equal(h.checks.length, 2);
});

test('graphs reject cycles, forward returns, missing agents and empty checks', () => {
  const bad = [
    [stage('a', { needs: ['b'] }), stage('b')],
    [stage('a', { routes: [{ outcome: 'failed', to: 'b' }] }), stage('b')],
    [stage('a'), stage('b', { routes: [{ outcome: 'failed', to: 'a' }] })],
    [stage('a', { routes: [{ outcome: 'passed', to: 'a' }] })],
    [stage('a', { agent: 'gemini' })],
    [stage('a', { kind: 'check', check: ' ' })],
    [stage('a', { check: 'one\ntwo' })],
    [stage('a', { attempts: 99 })],
    [stage('a'), stage('a')],
    [],
  ];
  for (const stages of bad) assert.throws(() => validateGraph(graph(stages), team), RangeError);
});

test('checks run in the project, report the exit code and stop with their children', async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'graph-check-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const node = '"' + process.execPath + '"';
  const run = (command, timeout) => new Promise((resolve) => runCheck(command, dir, resolve, timeout));
  assert.deepEqual(await run(node + ' -p "process.env.CI"'), { code: 0, output: '1' });
  assert.equal((await run(node + ' -e "process.exit(3)"')).code, 3);
  const slow = await run(node + ' -e "setTimeout(()=>{},60000)"', 300);
  assert.notEqual(slow.code, 0);
  assert.match(slow.output, /timeout/);
});

test('failure signatures ignore durations but keep counts', () => {
  assert.equal(signature('2 failed in 31 ms'), signature('2 failed in 1.2 s'));
  assert.equal(signature('duration_ms: 0.89'), signature('duration_ms: 1.127967'));
  assert.notEqual(signature('2 failed in 31 ms'), signature('1 failed in 31 ms'));
});

test('suggested checks come from the project root', (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'graph-suggest-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.deepEqual(suggestChecks(dir), []);
  fs.writeFileSync(path.join(dir, 'package.json'), '{"scripts":{"test":"node --test"}}');
  fs.writeFileSync(path.join(dir, 'main.tf'), '');
  assert.deepEqual(suggestChecks(dir), ['npm test', 'terraform validate']);
});

test('report access covers one folder and only for CLIs that support it', () => {
  const provider = (id) => ({ id, cli: id, available: true, command: id, args: [], modes: [{ id: '' }], efforts: [] });
  const args = (id, folder) => buildCommand(provider(id), {}, 'x', [], folder).args;
  assert.deepEqual(args('codex', path.resolve('/tmp/r')).slice(0, 2), ['--add-dir', path.resolve('/tmp/r')]);
  if (process.platform !== 'win32')
    assert.deepEqual(args('claude', '/tmp/r').slice(0, 4), ['--add-dir', '/tmp/r', '--allowedTools', 'Edit(//tmp/r/**)']);
  assert.ok(!args('claude', path.resolve('/tmp/a,Bash(b)')).includes('--allowedTools'));
  assert.ok(!args('gemini', path.resolve('/tmp/r')).includes('--add-dir'));
});

const loop = (extra = {}) =>
  graph(
    [
      stage('build'),
      stage('judge', { needs: ['build'], agent: team.at(-1).id, routes: [{ outcome: 'wrong_result', to: 'build' }] }),
    ],
    { rounds: 3, ...extra },
  );
const finish = (h, id, finished) => {
  fs.writeFileSync(path.join(h.run.reports, h.s(id).ticket + '.json'), JSON.stringify({ outcome: 'passed', summary: 'wynik ' + id, finished }));
  h.tick();
};

test('rounds repeat the graph, hand over earlier results and stop at the limit', (t) => {
  const h = harness(t, loop());
  h.tick();
  for (const round of [1, 2, 3]) {
    assert.equal(h.run.state.round, round);
    if (round === 1) fs.writeFileSync(path.join(h.run.reports, 'build.md'), 'stara notatka');
    h.report('build', 'passed', 'zmiana ' + round);
    h.tick();
    assert.ok(!h.opened.at(-1).prompt.includes('build.md)') || round === 1, 'notes of an old round are not inputs');
    h.report('judge', 'passed');
    h.tick();
  }
  assert.equal(h.run.state.status, 'done');
  assert.ok(!h.run.state.goal);
  assert.equal(h.opened.length, 6);
  assert.match(h.opened[2].prompt, /Runda 2 z 3/);
  assert.match(h.opened[2].prompt, /zmiana 1/);
  assert.ok(fs.existsSync(path.join(h.run.reports, 'round-1-build.md')));
});

test('only the closing agent can end the rounds, and only with an explicit true', (t) => {
  const h = harness(t, loop());
  h.tick();
  finish(h, 'build', true);
  h.tick();
  finish(h, 'judge', 'true');
  h.tick();
  assert.equal(h.run.state.round, 2);
  h.report('build', 'passed');
  h.tick();
  finish(h, 'judge', true);
  assert.equal(h.run.state.status, 'done');
  assert.equal(h.run.state.goal, true);
  assert.equal(h.run.brief().goal, true);
});

test('rounds respect the run limit and a restart keeps the round', (t) => {
  const h = harness(t, loop({ maxRuns: 3 }));
  h.tick();
  h.report('build', 'passed');
  h.tick();
  h.report('judge', 'passed');
  h.tick();
  h.report('build', 'passed');
  h.tick();
  assert.equal(h.run.state.reason, 'runs');
  h.make(false);
  assert.equal(h.run.state.round, 2);
  assert.equal(h.run.state.history.length, 1);
  assert.throws(() => validateGraph(loop({ rounds: 51 }), team), RangeError);
});
