import test from 'node:test';
import assert from 'node:assert/strict';
import { compareUsage, recommendLead } from './public/flow.js';

const member = (id, kind, tokens) => ({ id, state: 'running', usage: { kind, tokens } });
const running = ['codex', 'claude', 'gemini', 'copilot', 'codex2'].map((id) => member(id));

test('team delta is signed and requires a manually provided, positive solo total', () => {
  const team = [member('codex', 'total', 200), member('codex2', 'total', 100)];
  team[0].usage.cached = 50;
  assert.equal(compareUsage(team).total, 300);
  assert.equal(compareUsage(team).complete, true);
  assert.equal(compareUsage(team, 400).delta, -100);
  assert.equal(compareUsage(team, 400).percent, -25);
  assert.equal(compareUsage(team, 200).percent, 50);
  assert.equal(compareUsage(team, 300).percent, 0);
  for (const baseline of [undefined, 0, -1, 0.1, Infinity, NaN, '500']) {
    const result = compareUsage(team, baseline);
    assert.equal(result.baseline, null);
    assert.equal(result.delta, null);
    assert.equal(result.percent, null);
  }
});

test('partial totals do not include context, cached, output, turn or unclassified counts', () => {
  const team = ['total', 'reported', 'output', 'turn', 'cache'].map((kind, i) =>
    member('agent' + i, kind, 12),
  );
  team.push({ usage: { kind: 'context', remaining: 90 } }, { id: 'guest' });
  assert.deepEqual(compareUsage(team, 1000), {
    total: 12,
    count: 7,
    measured: 1,
    complete: false,
    kinds: { total: 1, reported: 1, output: 1, turn: 1, context: 1, cache: 1, missing: 1 },
    baseline: 1000,
    delta: null,
    percent: null,
  });
  assert.equal(compareUsage(running).total, null);
  assert.equal(compareUsage([]).complete, false);
  assert.equal(compareUsage([member('x', 'total', 0)]).total, 0);
  for (const tokens of [-1, null, NaN, Infinity, '0', 0.01]) {
    assert.equal(compareUsage([member('x', 'total', tokens)], 5).delta, null);
  }
  const overflow = [member('a', 'total', Number.MAX_SAFE_INTEGER), member('b', 'total', 1)];
  assert.equal(compareUsage(overflow, 5).delta, null);
});

test('routing recognizes Polish and English tasks, roles, duplicate agents and stable ties', () => {
  assert.deepEqual(recommendLead('Sprawdź kod', running), { id: 'claude', reason: 'review' });
  assert.deepEqual(recommendLead('Visual references', running), { id: 'gemini', reason: 'visual' });
  assert.deepEqual(recommendLead('Wdróż integrację', running), { id: 'codex', reason: 'code' });
  assert.deepEqual(recommendLead('Next', running), { id: 'codex', reason: 'available' });
  const team = [
    { id: 'codex2', role: 'Grafika i obrazy' },
    { id: 'copilot', role: 'Przegląd kodu' },
  ];
  assert.deepEqual(recommendLead('Zrób zdjęcia', running, team), { id: 'codex2', reason: 'visual' });
  assert.deepEqual(recommendLead('Review code', running, team), { id: 'copilot', reason: 'review' });
});

test('no automated choice of a blocked agent and idle terminals outrank busy ones', () => {
  const [codex, claude] = running;
  const busy = { ...codex, activity: { signal: { kind: 'working' } } };
  assert.deepEqual(recommendLead('Code', [busy, claude]), { id: 'claude', reason: 'available' });
  const blocked = [
    { ...claude, decision: { id: 'approval' } },
    { ...codex, available: false },
    ...['failed', 'exited', 'archived', 'external', 'waiting'].map((state) => ({ ...codex, state })),
    ...['quota', 'blocked', 'review', 'question'].map((kind) => ({
      ...codex,
      activity: { signal: { kind } },
    })),
  ];
  assert.deepEqual(recommendLead('Code', blocked), { id: null, reason: 'none' });
  assert.equal(recommendLead('Code', [codex], [{ id: 'codex', enabled: false }]).id, null);
  assert.equal(recommendLead('Review', [claude], [{ id: 'claude', available: false }]).id, null);
});
