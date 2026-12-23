import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { I18N: { t: (x) => x, lang: 'pl' } };
const { command, spoken, news } = await import('./public/voice.js');
const who = (id) => id;

test('only a short utterance is a command', () => {
  assert.equal(command('Start.'), 'submit');
  assert.equal(command('wyślij'), 'submit');
  assert.equal(command('od nowa'), 'reset');
  assert.equal(command('cisza'), 'quiet');
  assert.equal(command('start aplikacji ma trwać sekundę'), '');
  // Speech must never be able to answer a permission prompt.
  for (const word of ['tak', 'zezwól', 'zatwierdź', 'yes', 'allow']) assert.equal(command(word), '');
});

test('reading skips code, links and paths and stays short', () => {
  assert.equal(spoken('Zmieniłem `src/app/main.js`. Zobacz https://example.com/a?b=c teraz. Trzecie zdanie.'), 'Zmieniłem . Zobacz teraz.');
  assert.ok(spoken('słowo '.repeat(200)).length <= 281);
  assert.equal(spoken('Gotowe ```rm -rf x``` koniec.'), 'Gotowe koniec.');
});

test('news reports each change once and never on the first reading', () => {
  const stages = [{ id: 'build', title: 'Budowa', state: 'running' }];
  const base = { last: null, members: [{ id: 'codex', decision: null }], graph: { status: 'running', round: 1, stages } };
  const next = {
    last: { agent: 'codex', body: 'Budowa: passed\nEksport działa.', created: 2 },
    members: [{ id: 'codex', decision: { question: 'rm?' } }],
    graph: { status: 'running', round: 2, stages },
  };
  assert.deepEqual(news(undefined, next, who), []);
  const said = news(base, next, who).map((n) => n.text);
  assert.deepEqual(said, ['codex. Budowa. Eksport działa.', 'Zaczyna się runda 2.', 'codex prosi o zgodę. Sprawdź polecenie na ekranie.']);
  assert.deepEqual(news(next, next, who), []);
  assert.equal(news(next, { ...next, graph: { ...next.graph, status: 'paused' } }, who)[0].ask, true);
  assert.match(news(next, { ...next, graph: { ...next.graph, status: 'done', goal: true } }, who)[0].text, /Cel osiągnięty/);
});
