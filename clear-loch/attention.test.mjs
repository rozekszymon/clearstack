import test from 'node:test';
import assert from 'node:assert/strict';
import headless from '@xterm/headless';
import { agentHint, readActivityStamp, readAttention, workStatus } from './public/flow.js';

test('named Codex steps survive a tip and the editor footer but never a newer reply', async () => {
  const task='• Refining fallback parsing (21m 49s • esc to interrupt)';
  const lines=[task,'  └ Tip: Use ctrl+x p to open presets.', '› Ask Codex to do anything','  4 warnings'];
  assert.deepEqual((await snapshot(lines)).hint,{kind:'working',detail:'Refining fallback parsing'});
  assert.equal((await snapshot([task,'• Nowa odpowiedź.', '› Ask Codex to do anything'])).hint,null);
  assert.equal((await snapshot(['› wpis','• Reading C:\\Users\\Private (1m 2s • esc to interrupt)'])).hint.detail,'');
});

test('explicit completion stays separate from feedback, silence and an open terminal', async () => {
  for (const phrase of ['Praca zakończona: testy przeszły.', 'Task complete: tests passed.'])
    assert.equal((await snapshot(['• '+phrase,'› Ask Codex to do anything'])).hint?.kind,'done');
  const member={id:'codex',state:'running',activity:{changedAt:100,signal:null}};
  const room={last:{agent:'codex',kind:'result',body:'TEST-42 zakończone lokalnie. Testy przeszły.'}};
  assert.equal(workStatus(member, room),'local');
  assert.equal(workStatus({...member,id:'claude'},room,100),'running');
  assert.equal(workStatus({...member,state:'waiting'},room),'waiting');
  for(const kind of ['working','review','question','quota','blocked'])
    assert.equal(workStatus({...member,activity:{signal:{kind},pulseAt:100}},room,120),kind);
  assert.equal(workStatus(member,{last:{...room.last,kind:'offer'}},100),'running');
  assert.equal(workStatus(member,{last:{...room.last,body:'Nie zakończono lokalnie.'}},100),'running');
  assert.equal(workStatus(member,null,200000),'quiet');
  assert.equal(workStatus({...member,state:'exited'},null),'exited');
});

test('quiet time is configurable and never takes priority over activity or permission requests', () => {
  const m = { state: 'running', activity: { changedAt: 100, signal: null } };
  assert.equal(agentHint(m, 3, 180099), null);
  assert.equal(agentHint(m, 3, 180100)?.kind, 'quiet');
  assert.equal(agentHint(m, 0, 900100), null);
  for (const kind of ['working', 'quota', 'review', 'question', 'blocked']) {
    m.activity.signal = { kind };
    assert.equal(agentHint(m, 3, 900100)?.kind, kind);
    assert.equal(agentHint({ ...m, decision: {} }, 3, 900100), null);
    for (const state of ['waiting', 'exited', 'archived', 'failed', 'external'])
      assert.equal(agentHint({ ...m, state }, 3, 900100), null);
  }
});

async function snapshot(lines, cols = 90, rows = 20) {
  const term = new headless.Terminal({ cols, rows, allowProposedApi: true });
  try {
    await new Promise((ok) => term.write(lines.join('\r\n'), ok));
    term.scrollToTop();
    return { hint: readAttention(term), stamp: readActivityStamp(term) };
  } finally {
    term.dispose();
  }
}

const quota = [
  '⚠ Individual quota reached. Please upgrade',
  'your subscription to increase limits.',
  'Resets in 166h8m27s.',
  'Error ID: a7f2fa6b-827f-4930-aafc-',
  '4b7dea243d21-203',
];
const footer = ['───────────────────────', '> ', '───────────────────────', '? for shortcuts'];
const review = [
  '• Wszystkie trzy porównania są już dostępne w',
  'Próba LOCH · A/B, a podgląd w pokoju jest',
  'aktualny. Oceny zostawiłem Tobie. Bez',
  'commitów i pushowania.',
];

test('quota uses only the reset duration, never diagnostic details or upgrade text', async () => {
  assert.deepEqual((await snapshot([...quota, ...footer], 25)).hint, {
    kind: 'quota',
    detail: '',
    reset: '166h8m27s',
  });
  assert.deepEqual((await snapshot(['⚠️ Osiągnięto indywidualny limit. Reset za 2 godz 12 min.'])).hint, {
    kind: 'quota',
    detail: '',
    reset: '2 godz 12 min',
  });
  assert.deepEqual((await snapshot(['Individual quota reached.'])).hint, { kind: 'quota', detail: '' });
});

test('review can appear just before a short wrap-up, with controls and narrow soft wraps', async () => {
  const result = await snapshot(
    ['› Popraw ujęcia', ...review, '› Ask Codex to do anything', '? for shortcuts'],
    23,
  );
  assert.deepEqual(result.hint, { kind: 'review', detail: 'Oceny zostawiłem Tobie.' });
  assert.equal(
    (await snapshot(['✦ The side-by-side preview is ready for your review.'])).hint?.kind,
    'review',
  );
});

test('direct user questions and explicit blockers are distinct from progress', async () => {
  for (const prompt of [
    'Który wariant wybierasz?',
    'Czy mam poprawić kolory?',
    'Which version do you prefer?',
  ]) {
    assert.deepEqual((await snapshot(['• Gotowe. ' + prompt])).hint, { kind: 'question', detail: prompt });
  }
  for (const prompt of [
    'Nie mogę kontynuować bez danych.',
    'I am blocked on your choice.',
    'Login required.',
  ]) {
    assert.deepEqual((await snapshot(['✦ ' + prompt])).hint, { kind: 'blocked', detail: prompt });
  }
});

test('explicit status labels work at the start of output lines and not inside prompt instructions', async () => {
  for (const [label, kind] of [
    ['Do oceny', 'review'],
    ['Ready for review', 'review'],
    ['Potrzebuję decyzji', 'question'],
    ['I need your decision', 'question'],
    ['Blokada', 'blocked'],
    ['Blocked', 'blocked'],
  ]) {
    const detail = 'Poprawiony formularz. Próba A/B?';
    const text = label + ': ' + detail;
    assert.deepEqual((await snapshot(['✦ ' + text], 19)).hint, { kind, detail });
    assert.equal((await snapshot(['› ' + text])).hint, null);
    assert.equal((await snapshot(['When ready write "' + text + '"'])).hint, null);
  }
});

test('private paths, error IDs and secrets stay out of details', async () => {
  for (const text of [
    'C:\\Users\\Me\\test',
    '/home/user/task',
    'Error ID: 12345',
    'token: abc',
    'API_KEY=x',
  ]) {
    const result = await snapshot(['● Please review ' + text]);
    assert.deepEqual(result.hint, { kind: 'review', detail: '' });
    assert.ok(result.stamp.length <= 7);
  }
});

test('ignore progress, CLI approvals, quotes and pasted prompts, including multi-line text', async () => {
  for (const lines of [
    ['● Thought for 28.4s (Ready for review?)', '● Ran 5 commands (2 failed)'],
    [
      'Compacted while idle, cleared the prompt cache.',
      '0 tokens',
      '❯',
      '⏵⏵ auto mode on (shift+tab to cycle)',
    ],
    ['Allow this action? [y/N]'],
    ['Would you like to run the following command?', '› 1. Yes', '2. No', 'Enter to confirm'],
    ['› Który wariant wybierasz?'],
    ['> Please review changes', 'Który wariant wybierasz?'],
    ['User: Individual quota reached.'],
    ['"Which version do you prefer?"'],
    ['● I will ask when it is ready for review.'],
    ['Nothing is ready for review.'],
    ['● I ran the tests.'],
    ['Czy dzisiaj pada?'],
    [],
  ])
    assert.equal((await snapshot(lines)).hint, null, lines.join(' / '));
});

test('new work, completed work and user replies supersede stale attention', async () => {
  for (const lines of [
    [...quota, '› Try again'],
    [...quota, '● Ran 4 commands'],
    [...quota, 'Tests completed.'],
    [...review, '› Wybieram B'],
    [...review, '• Nowa wersja gotowa.'],
    ['⚠ Individual quota reached.', 'X', 'Y', 'Z', 'Finished.'],
  ]) {
    assert.equal((await snapshot(lines)).hint, null, lines.join(' / '));
    assert.equal((await snapshot(lines, 90, 4)).hint, null, lines.join(' / '));
  }
});

test('spinner and counter changes do not count as progress, actual output does', async () => {
  for (const [a, b] of [
    ['• Working (12m 28s • esc to interrupt)', '• Working (13m 3s • esc to interrupt)'],
    ['✶ Kerfuffling… (19m 8s · ↓ 15.7k tokens)', '✻ Kerfuffling… (19m 10s · ↓ 15.9k tokens)'],
    ['⠸ Thinking...', '⠹ Thinking...'],
  ]) {
    const first = await snapshot([...quota, a, '0 tokens', '? for shortcuts']);
    const next = await snapshot([...quota, b, '951 tokens', '? for shortcuts']);
    assert.equal(first.hint?.kind, 'working', a);
    assert.equal(next.hint?.kind, 'working', b);
    assert.equal(first.stamp, next.stamp);
    assert.notEqual(first.stamp, (await snapshot([...quota, 'Test passed.', b])).stamp);
  }
});
