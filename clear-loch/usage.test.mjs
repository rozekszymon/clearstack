import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import headless from '@xterm/headless';
import pty from 'node-pty';
import { readUsage } from './public/flow.js';
import { TerminalSession } from './terminals.mjs';

async function usage(text, cols = 100, rows = 12) {
  const term = new headless.Terminal({ cols, rows, allowProposedApi: true });
  try {
    await new Promise((ok) => term.write(text, ok));
    return readUsage(term);
  } finally {
    term.dispose();
  }
}

test('visible Claude output, wrapped spinner, turn counts and standalone counters stay distinct', async () => {
  assert.deepEqual(await usage('\x1b[34m✶ Kerfuffling… (19m 8s · ↓ 15.7k tokens)\x1b[0m', 25), {
    tokens: 15700,
    kind: 'output',
    remaining: null,
  });
  assert.deepEqual(await usage('✻ Working… (1m · 11,235 tokens · esc to interrupt)'), {
    tokens: 11235,
    kind: 'turn',
    remaining: null,
  });
  assert.deepEqual(await usage('115969 tokens'), { tokens: 115969, kind: 'reported', remaining: null });
  assert.deepEqual(await usage('0 tokens'), { tokens: 0, kind: 'reported', remaining: null });
});

test('Codex and Gemini context percentages never turn into estimated token totals', async () => {
  for (const line of [
    '70% context left',
    'gpt-6.3-astra · 70% context left · ~/src',
    'gemini-2.5-pro (70% context left)',
    '? for shortcuts    70% context left',
  ]) {
    assert.deepEqual(await usage(line), { tokens: null, kind: 'context', remaining: 70 });
  }
  assert.deepEqual(await usage('│ Context window: 82% left (49.1K used / 272K) │'), {
    tokens: 49100,
    kind: 'context',
    remaining: 82,
  });
  assert.deepEqual(
    await usage('Token usage: total=1,753 input=1,056 (+ 2,567 cached) output=697 (reasoning 3)'),
    { tokens: 1753, kind: 'total', remaining: null },
  );
  assert.deepEqual(await usage('Total tokens: 1.2M\r\n0% context left'), {
    tokens: 1200000,
    kind: 'total',
    remaining: 0,
  });
});

test('ignore prompts, reports, obsolete counters, unrelated percentages and other numbers', async () => {
  for (const text of [
    'I measured 13,850 tokens today.',
    'The model has 70% context left',
    '● Example (7 tokens)',
    '› 1234 tokens',
    '$ echo 1234 tokens',
    '✶ Waiting… (5s · 2.1k tokens/s)',
    'Input: 200 tokens, output: 100 tokens',
    '99% left',
    '107% context left',
    '25 tokens per second',
    '42 tokens\r\nhidden\r\nnew\r\nend',
  ])
    assert.equal(await usage(text, 100, 3), null, text);
  assert.deepEqual(await usage('10 tokens\r\n11 tokens\r\n11 tokens'), {
    tokens: 11,
    kind: 'reported',
    remaining: null,
  });
});

test('the PTY retains its last reading after screen clears and drains final usage before disposal', async (t) => {
  const proc = {
    onData(fn) {
      this.emit = fn;
    },
    onExit(fn) {
      this.exit = fn;
    },
    write() {
      assert.fail('never send input to collect usage');
    },
  };
  t.mock.method(pty, 'spawn', () => proc);
  const session = new TerminalSession({ command: 'simulator' });
  const waitFor = async (expected) => {
    for (let i = 0; i < 75 && session.summary().usage?.tokens !== expected; i++) await sleep(20);
    assert.equal(session.summary().usage?.tokens, expected);
  };
  assert.equal(session.summary().usage, null);
  proc.emit('✶ Working… (15s · ↓ 1.5k tokens)');
  await waitFor(1500);
  const prior = session.summary().usage;
  proc.emit('\x1b[2J\x1b[HNo counter here');
  await sleep(150);
  assert.equal(session.summary().usage, prior);
  proc.emit('\r\nTotal tokens: 115,969');
  proc.exit({ exitCode: 0 });
  await waitFor(115969);
  assert.equal(session.summary().state, 'exited');
});
