import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import pty from 'node-pty';
import { TerminalSession } from './terminals.mjs';

async function until(check, timeout = 3000) {
  const end = Date.now() + timeout;
  while (!check()) {
    if (Date.now() > end) assert.fail('Timed out waiting for terminal state');
    await sleep(20);
  }
}

function fake(t) {
  const writes = [],
    changes = [];
  const proc = {
    onData(fn) {
      this.emit = fn;
    },
    onExit(fn) {
      this.exit = fn;
    },
    kill() {
      this.exit({ exitCode: 23 });
    },
    write(text) {
      writes.push(text);
    },
    resize(cols, rows) {
      this.dim = [cols, rows];
    },
  };
  t.mock.method(pty, 'spawn', () => proc);
  const session = new TerminalSession({
    command: 'fake-cli',
    onChange: () => changes.push(session.summary().state),
  });
  t.after(() => session.stop());
  return { session, proc, writes, changes };
}

const redraw = '\x1b[2J\x1b[H';
const codexQuestion = 'Would you like to run the following command?';
function codexMenu(command, focus = 0) {
  const options = ['Yes, proceed (y)', 'No, and tell Codex what to do differently (esc)'];
  return (
    redraw +
    [
      codexQuestion,
      '',
      'Reason: Inspect a local file.',
      '$ ' + command,
      '',
      ...options.map((label, index) => (index === focus ? '› ' : '  ') + (index + 1) + '. ' + label),
      'Press enter to confirm or esc to cancel',
    ].join('\r\n')
  );
}

async function show({ proc, session }, screen) {
  proc.emit(screen);
  await until(() => session.summary().state === 'waiting');
  const { decision } = session.summary();
  assert.equal(typeof decision?.id, 'string');
  assert.ok(decision.id.length > 0);
  return decision;
}

test('Gemini progress bullets and auto mode hints are not pending approvals', async (t) => {
  const { proc, session, changes, writes } = fake(t);
  proc.emit(
    [
      '● Thought for 1m 2s (Visual...)',
      '● Ran 5 commands (2 failed)',
      '● Running ($scratch ...) (ctrl+o to expand)',
      '> Auto mode: edits & safe commands auto-approved (shift+tab to cycle)',
      'esc to cancel   auto · Gemini 4 Hydrogen · high',
    ].join('\r\n'),
  );
  await sleep(220);
  assert.equal(session.summary().state, 'running');
  assert.equal(session.summary().decision, null);
  assert.ok(!changes.includes('waiting'));
  assert.deepEqual(writes, []);
});

test('message input cannot answer approvals or inject extra terminal controls', async (t) => {
  const terminal = fake(t);
  const { session, writes, proc } = terminal;
  for (const payload of ['', '\x1b[A', 'one\rconfirm', '\x03', 'a'.repeat(4001)])
    assert.throws(() => session.message(payload), RangeError);
  await show(terminal, 'Allow this action? [y/N]');
  assert.throws(() => session.message('yes'), RangeError);
  assert.deepEqual(writes, []);
  proc.emit(redraw + 'Ready');
  await until(() => session.summary().state === 'running');
  const sent = session.message('one\ntwo');
  assert.deepEqual(writes, ['one two']);
  assert.throws(() => session.message('duplicate'), RangeError);
  assert.equal(await sent, true);
  assert.deepEqual(writes, ['one two', '\r']);
});

test('a permission request during the paste delay never receives Enter', async (t) => {
  const terminal = fake(t);
  const sent = terminal.session.message('Test the update');
  await show(terminal, codexMenu('npm test'));
  assert.equal(await sent, false);
  assert.deepEqual(terminal.writes, ['Test the update']);
  assert.equal(terminal.session.summary().state, 'waiting');
});

test('manual terminal input or a stopped process cancels the delayed Enter', async (t) => {
  const { session, writes } = fake(t);
  const sent = session.message('Hello');
  session.write('!');
  assert.equal(await sent, false);
  assert.deepEqual(writes, ['Hello', '!']);
  const next = session.message('Next');
  session.stop();
  assert.equal(await next, false);
  assert.deepEqual(writes, ['Hello', '!', 'Next']);
});

const codexInput = (text = 'Ask Codex to do anything') =>
  redraw + '› ' + text + '\r\n  GPT-6 high · project\r\n  ? for shortcuts\x1b[1;3H';
const claudeInput = (text = '') =>
  redraw +
  '─────────────\r\n❯ ' +
  text +
  '\r\n─────────────\r\n▶▶ auto mode on (shift+tab to cycle)\x1b[2;3H';

async function showInput({ session, proc }, data) {
  const before = session.summary().activity.changedAt;
  proc.emit(data);
  await until(() => session.summary().activity.changedAt > before);
}

for (const [agent, screen] of [
  ['Codex', codexInput],
  ['Claude', claudeInput],
]) {
  test(agent + ' keeps an existing draft and requires a matching paste before Enter', async (t) => {
    const terminal = fake(t);
    const { session, proc, writes } = terminal;
    await showInput(terminal, screen('Unsent draft'));
    assert.throws(() => session.message('New task'), /szkic/);
    assert.deepEqual(writes, []);
    await showInput(terminal, '\x1b[?2004h' + screen());
    const paste = '\x1b[200~New task\x1b[201~';
    const sent = session.message('New task');
    assert.deepEqual(writes, [paste]);
    proc.emit(screen('New task'));
    assert.equal(await sent, true);
    assert.deepEqual(writes, [paste, '\r']);
    await showInput(terminal, screen());
    const changed = session.message('New task');
    proc.emit(screen('New task with an edit'));
    assert.equal(await changed, false);
    assert.deepEqual(writes, [paste, '\r', paste]);
  });
}

test('slow partial echo and a cursor query do not lose or duplicate a Codex note', async (t) => {
  const terminal = fake(t);
  const { session, proc, writes } = terminal;
  await showInput(terminal, codexInput());
  const sent = session.message('Postęp prac?');
  proc.emit(codexInput('Postęp') + '\x1b[6n');
  await sleep(350);
  assert.equal(writes.includes('\r'), false);
  proc.emit(codexInput('Postęp prac?'));
  assert.equal(await sent, true);
  assert.deepEqual(writes.filter(w => !w.startsWith('\x1b')), ['Postęp prac?', '\r']);
});

test('approval during slow echo cancels submission even if the draft reappears', async (t) => {
  const terminal = fake(t);
  const { session, proc, writes } = terminal;
  await showInput(terminal, codexInput());
  const sent = session.message('Check');
  await sleep(320);
  await show(terminal, codexMenu('npm test'));
  proc.emit(codexInput('Check'));
  assert.equal(await sent, false);
  assert.deepEqual(writes, ['Check']);
});

test('a recognized prompt must still be visible and show the pasted text', async (t) => {
  const terminal = fake(t);
  const { session, proc, writes } = terminal;
  await showInput(terminal, codexInput());
  assert.equal(await session.message('No echo'), false);
  const sent = session.message('Lost prompt');
  proc.emit(redraw + 'Other output');
  assert.equal(await sent, false);
  assert.deepEqual(writes, ['No echo', 'Lost prompt']);
});

test('scope is taken from each option offered by the CLI', async (t) => {
  const { options, kind } = await show(
    fake(t),
    [
      'Allow execution of: npm test?',
      '● 1. Allow once',
      '2. Allow for this session',
      '3. Always allow',
      '4. Deny',
    ].join('\r\n'),
  );
  assert.equal(kind, 'menu');
  assert.deepEqual(
    options.map((o) => o.scope || o.intent),
    ['once', 'session', 'rule', 'deny'],
  );
});

test('a short yes/no answer is validated, single-use and safe against concurrent browser clicks', async (t) => {
  const terminal = fake(t);
  const { session, writes } = terminal;
  const { id } = await show(terminal, 'Continue? [y/N]');
  for (const index of [-1, 2, '1', 0.5]) await assert.rejects(session.answer(id, index), RangeError);
  await assert.rejects(session.answer('wrong-id', 1), RangeError);
  assert.deepEqual(writes, []);
  const results = await Promise.allSettled([session.answer(id, 1), session.answer(id, 0)]);
  assert.deepEqual(results[0], { status: 'fulfilled', value: true });
  assert.equal(results[1].status, 'rejected');
  assert.ok(results[1].reason instanceof RangeError);
  await assert.rejects(session.answer(id, 1), RangeError);
  assert.equal(writes.join(''), 'n\r');
});

test('Codex shows the command details and confirms only the selected entry', async (t) => {
  const terminal = fake(t);
  const { session, writes } = terminal;
  const decision = await show(terminal, codexMenu('Get-Content first.txt'));
  assert.equal(decision.question, codexQuestion);
  assert.match(String(decision.detail), /Get-Content first\.txt/);
  assert.equal(decision.options.length, 2);
  assert.match(decision.options[0].label, /^Yes/);
  assert.match(decision.options[1].label, /^No/);
  assert.deepEqual(writes, []);
  assert.equal(await session.answer(decision.id, 0), true);
  assert.deepEqual(writes, ['\r']);
});

test('a changed command invalidates the first click even with the same question and labels', async (t) => {
  const terminal = fake(t);
  const { proc, session, writes } = terminal;
  const { id } = await show(terminal, codexMenu('Get-Content first.txt'));
  proc.emit(codexMenu('Get-Content second.txt'));
  await until(() => String(session.summary().decision?.detail).includes('second.txt'));
  assert.notEqual(session.summary().decision.id, id);
  await assert.rejects(session.answer(id, 0), RangeError);
  assert.deepEqual(writes, []);
});

test('a queued redraw blocks attachments and only an unchanged prompt accepts the selected answer', async (t) => {
  const terminal = fake(t);
  const { proc, session, writes } = terminal;
  const menu = codexMenu('Get-Content first.txt');
  const { id } = await show(terminal, menu);
  proc.emit(menu);
  assert.throws(() => session.message('See the screenshot\n/room/note.png'), RangeError);
  assert.deepEqual(writes, []);
  assert.equal(await session.answer(id, 1), true);
  assert.deepEqual(writes, ['\x1b']);
  const next = await show(terminal, codexMenu('Get-Content second.txt'));
  proc.emit(codexMenu('Get-Content third.txt'));
  await assert.rejects(session.answer(next.id, 0), RangeError);
  assert.deepEqual(writes, ['\x1b']);
});

test('menu selection waits for a redraw confirming focus before sending Enter', async (t) => {
  const terminal = fake(t);
  const { proc, session, writes } = terminal;
  const menu = (cursor) =>
    redraw +
    'Choose a review style?\r\n' +
    (cursor === 0 ? '❯ ' : '  ') +
    '1. Quick\r\n' +
    (cursor === 1 ? '❯ ' : '  ') +
    '2. Full\r\n' +
    '  3. Cancel\r\nEnter to select';
  const { id } = await show(terminal, menu(0));
  const answer = session.answer(id, 1);
  await until(() => writes.length);
  await sleep(100);
  assert.deepEqual(writes, ['\x1b[B']);
  proc.emit(menu(1));
  assert.equal(await answer, true);
  assert.deepEqual(writes, ['\x1b[B', '\r']);
});

test('a different command after the arrow aborts navigation without confirming anything', async (t) => {
  const terminal = fake(t);
  const { proc, session, writes } = terminal;
  const { id } = await show(terminal, codexMenu('Get-Content first.txt', 1));
  const rejected = assert.rejects(session.answer(id, 0), RangeError);
  await until(() => writes.length);
  assert.deepEqual(writes, ['\x1b[A']);
  proc.emit(codexMenu('Get-Content second.txt', 0));
  await rejected;
  assert.deepEqual(writes, ['\x1b[A']);
});
test('Codex rejection uses the displayed Escape shortcut without confirming the focused yes', async (t) => {
  const terminal = fake(t);
  const { id } = await show(terminal, codexMenu('npm test'));
  await terminal.session.answer(id, 1);
  assert.deepEqual(terminal.writes, ['\x1b']);
});

test('approval menus use the visible screen and never send automatic answers', async (t) => {
  const { proc, session, writes, changes } = fake(t);
  for (const [question, menu] of [
    [
      'Would you like to run the following command?',
      '› 1. Yes, proceed (y)\r\n2. No, and tell Codex what to do differently (esc)',
    ],
    ['Do you want to proceed?', '❯ 1. Yes\r\n  2. Yes, allow all edits\r\n  3. No\r\nEsc to cancel'],
    ['Do you trust the files in this folder?', '│ ● 1. Trust folder │\r\n│ 2. No, exit │'],
    ['Allow execution of: git?', '● 1. Allow once\r\n2. Allow for this session\r\n3. Deny'],
    ['Który wariant wybrać?', '❯ 1. Czerwony\r\n2. Niebieski\r\nEnter to select'],
    ['Zezwolić na odczyt? [T/n]', ''],
  ]) {
    proc.emit('\x1b[2J\x1b[H\x1b[33m' + question + '\x1b[m\r\n');
    proc.emit(menu);
    await until(() => session.summary().state === 'waiting');
    assert.ok(session.summary().reason.includes(question));
    proc.emit('\x1b[2J\x1b[HWorking…');
    await until(() => session.summary().state === 'running');
  }
  proc.emit('\x1b[2J\x1b[H1. Read the file\r\n2. Write tests\r\n❯ Do you want to proceed?');
  await sleep(180);
  assert.equal(session.summary().state, 'running');
  assert.equal(changes.length, 12);
  assert.deepEqual(writes, []);
});

test('independent readers, input validation, resize, exit and bounded replay', async (t) => {
  const { session, proc, writes } = fake(t);
  proc.emit('first');
  const first = session.read();
  proc.emit('second');
  assert.equal(session.read(first.seq).data, 'second');
  assert.equal(session.read(0).data, 'firstsecond');
  assert.equal(session.read(999).reset, true);
  assert.equal(session.read(session.summary().seq).data, '');
  session.write('\x1b[B');
  assert.deepEqual(writes, ['\x1b[B']);
  session.resize(72, 12);
  assert.deepEqual(proc.dim, [72, 12]);
  assert.equal(session.summary().cols, 72);
  assert.throws(() => session.resize(100000, 30), RangeError);
  assert.throws(() => session.write('A'.repeat(1024 * 1024 + 1)), RangeError);
  for (let i = 0; i < 40; i++) proc.emit('\x1b[0m'.repeat(16384));
  const replay = session.read(first.seq);
  assert.equal(replay.reset, true);
  assert.ok(replay.data.length && Buffer.byteLength(replay.data) <= 2 * 1024 * 1024);
  assert.equal(session.stop(), true);
  assert.equal(session.stop(), false);
  assert.equal(session.summary().exitCode, 23);
  assert.equal(session.summary().state, 'exited');
  assert.equal(session.write('unused'), false);
});

test('real PTY accepts a human choice and releases the worker on natural exit', async (t) => {
  const source = [
    'process.stdin.setRawMode(true)',
    "process.stdout.write('Continue? [y/N]')",
    "process.stdin.once('data', b => process.stdout.write('RESULT-' + b.toString(), () => process.exit(0)))",
  ].join(';');
  const session = new TerminalSession({ command: process.execPath, args: ['-e', source] });
  t.after(() => session.stop());
  await until(() => session.summary().state === 'waiting', 6000);
  assert.equal(session.read().data.includes('RESULT-'), false);
  session.resize(99, 26);
  session.write('n');
  await until(() => session.summary().state === 'exited', 6000);
  assert.match(session.read().data, /RESULT-n/);
  assert.equal(session.summary().exitCode, 0);
});

test('operator can stop an active terminal', async (t) => {
  const session = new TerminalSession({
    command: process.execPath,
    args: ['-e', 'console.log("ready"); setInterval(()=>{},1000)'],
  });
  t.after(() => session.stop());
  await until(() => session.read().data.includes('ready'), 6000);
  assert.ok(session.stop());
  await until(() => session.summary().state === 'exited', 6000);
});
