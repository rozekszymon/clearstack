import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import pty from 'node-pty';
import { TerminalSession } from './terminals.mjs';

test('activity follows meaningful output, never answers prompts and clears on approval or exit', async (t) => {
  const writes = [];
  let emit, exit;
  t.mock.method(pty, 'spawn', () => ({
    onData(fn) {
      emit = fn;
    },
    onExit(fn) {
      exit = fn;
    },
    write(data) {
      writes.push(data);
    },
    kill() {
      exit({ exitCode: 0 });
    },
  }));
  const session = new TerminalSession({ command: 'fake-cli' });
  t.after(() => session.stop());
  const initial = session.summary().activity;
  assert.ok(Number.isSafeInteger(initial.changedAt));
  assert.equal(initial.signal, null);

  async function show(text, ready) {
    emit('\x1b[2J\x1b[H' + text);
    for (let i = 0; i < 100; i++) {
      await sleep(20);
      const { activity } = session.summary();
      if (ready(activity)) return activity;
    }
    assert.fail('Timed out waiting for activity');
  }
  const quota = (s) => '⚠ Individual quota reached.\r\nResets in ' + s + 's.';
  const first = await show(quota(50), (a) => a?.signal?.reset === '50s');
  assert.equal(first.signal.kind, 'quota');
  const tick = await show(quota(49), (a) => a?.signal?.reset === '49s');
  assert.equal(tick.changedAt, first.changedAt);
  const review = await show('● Do oceny: Poprawiony formularz.', (a) => a?.signal?.kind === 'review');
  assert.ok(review.changedAt > tick.changedAt);
  assert.equal(session.summary().state, 'running');
  assert.equal(session.summary().decision, null);
  await show('Allow this action? [y/N]', (a) => a === null);
  assert.equal(session.summary().state, 'waiting');
  assert.ok(session.summary().decision);
  await show('● Ready for review: Updated form.', (a) => a?.signal?.kind === 'review');
  assert.deepEqual(writes, []);
  session.stop();
  assert.equal(session.summary().activity, null);
});
