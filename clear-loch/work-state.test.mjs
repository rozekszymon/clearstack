import test from 'node:test';
import assert from 'node:assert/strict';
import headless from '@xterm/headless';
import { agentHint, sampleActivity, queueState, matchesDraft, noteRoute } from './public/flow.js';

function screen(t) {
  const term = new headless.Terminal({ cols: 54, rows: 18, allowProposedApi: true });
  t.after(() => term.dispose());
  let sample;
  return async (text, now, decision = null) => {
    await new Promise((resolve) => term.write('\x1b[2J\x1b[H' + text, resolve));
    sample = sampleActivity(term, sample, decision, now);
    return { state: 'running', activity: sample.activity, decision };
  };
}
test('outbox requires an empty editor on the original process, including narrow wrapped prompts', async (t) => {
  const show = screen(t);
  const inspect = async (text) => queueState(await show(text, 1000));
  assert.equal(
    await inspect('• Working (2m 8s · esc to interrupt)\r\n› Ask Codex to do anything'),
    'working',
  );
  assert.equal(await inspect('• Done\r\n› Ask Codex to do anything'), 'ready');
  assert.equal(
    await inspect('› check several screens in the browser then verify in the mobile client too'),
    'draft',
  );
  assert.equal(await inspect('• Done\r\n› Check these images   ↑\r\n  hello\r\n  '), 'draft');
  assert.equal(
    await inspect('❯ review map\r\n─────────────\r\n  ⏵⏵ auto mode on (shift+tab to cycle)\x1b[1;3H'),
    'draft',
  );
  assert.equal(
    await inspect('❯ \r\n─────────────\r\n  ⏵⏵ auto mode on (shift+tab to cycle)\x1b[1;3H'),
    'ready',
  );
  assert.equal(await inspect('All done.'), 'unknown');
  assert.equal(queueState(await show('› ', 1000, { id: 'approve' })), 'approval');
  assert.equal(queueState(await show('› ', 1000), 'old'), 'ended');
  assert.equal(matchesDraft('extra input\nhello', 'hello'), false);
  assert.equal(matchesDraft('hello there\nimage.png', 'hello there image.png'), true);
});
test('work follows the agent displaying progress and ends on handoff, completion or a permission dialog', async (t) => {
  const show = screen(t);
  const working = '• Working (12m 28s · esc to interrupt)\r\n› Ask Codex to do anything';
  const kind = async (text, decision) => agentHint(await show(text, 1000, decision), 3, 1001)?.kind;
  assert.equal(await kind('› Write a summary'), undefined);
  assert.equal(await kind(working), 'working');
  assert.equal(await kind(working, { id: 'a' }), undefined);
  assert.equal(await kind('✶ Kerfuffling… (19m 8s · ↓ 15.7k tokens)'), 'working');
  assert.equal(await kind('• Do oceny: Poprawiony formularz.'), 'review');
  assert.equal(await kind('⚠ Individual quota reached.'), 'quota');
  assert.equal(await kind('• Tests passed.'), undefined);
});
test('Codex stays busy through both spinner frames and tips', async (t) => {
  const show = screen(t);
  for (const bullet of ['•', '◦']) {
    const m = await show(bullet + ' Working (25m 10s • esc to interrupt)\r\n  └ Tip: Press ctrl+g.\r\n› ', 1000);
    assert.equal(queueState(m), 'working');
    assert.equal(agentHint(m, 3, 1100).kind, 'working');
    const task = await show(bullet + ' Running checks (2m • esc to interrupt)\r\n› ', 1200);
    assert.equal(task.activity.signal.detail, 'Running checks');
  }
});
test('team notes go to available Codex independently of Claude drafts and approvals', () => {
  const codex = { id: 'codex', state: 'running', activity: { emptyPrompt: true, signal: { kind: 'working' } } };
  const claude = { id: 'claude', state: 'running', activity: { hasDraft: true } };
  const waiting = { ...codex, state: 'waiting' };
  assert.deepEqual([codex, claude, waiting].map(m => noteRoute(m, 'Status?')), ['send', 'queue', 'queue']);
  assert.equal(noteRoute({ ...codex, id: 'claude' }, 'Hello'), 'queue');
  assert.equal(noteRoute({ ...codex, activity: { signal: { kind: 'working' } } }, 'Hello'), 'queue');
  assert.equal(noteRoute(codex, 'Hello', true), 'queue');
  assert.equal(noteRoute(codex, '/status', true), 'blocked');
  for (const m of [claude, waiting]) assert.equal(noteRoute(m, '  /status'), 'blocked');
});
test('only a new progress signal refreshes motion, ordinary cursor repaints expire', async (t) => {
  const show = screen(t);
  const busy = '• Working (1s · esc to interrupt)';
  const first = await show(busy, 1000);
  const repaint = await show(busy + '\x1b[?25l', 13000);
  assert.equal(repaint.activity.pulseAt, first.activity.pulseAt);
  assert.equal(agentHint(repaint, 0, 15999)?.kind, 'working');
  assert.equal(agentHint(repaint, 0, 16000), null);
  assert.equal(agentHint(repaint, 3, 181000)?.kind, 'quiet');
  const next = await show('• Working (20s · esc to interrupt)', 20000);
  assert.equal(agentHint(next, 3, 21000)?.kind, 'working');
  assert.equal(next.activity.changedAt, first.activity.changedAt);
  assert.equal(agentHint({ ...next, state: 'exited' }, 3, 21000), null);
});
