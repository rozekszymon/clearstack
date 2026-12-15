import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { claudeUsage } from './usage-claude.mjs';

const room = 'abc01234';
const encode = (rows) => rows.map((row) => JSON.stringify(row) + '\n').join('');
function fixture(t) {
  const home = mkdtempSync(join(realpathSync.native(tmpdir()), 'loch-claude-'));
  const previous = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = home;
  t.after(() => {
    if (previous === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = previous;
    rmSync(home, { recursive: true, force: true });
  });
  const cwd = join(home, 'Test project');
  const dir = join(home, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(dir, { recursive: true });
  const start = Date.now();
  return {
    read: (agent = 'claude', id = room, when = start) => claudeUsage(id, agent, when, cwd),
    seed(...rows) {
      const file = join(dir, randomUUID() + '.jsonl');
      writeFileSync(file, encode(rows), { flag: 'wx' });
      return file;
    },
    start,
  };
}
const user = (content) => ({ type: 'user', message: { role: 'user', content } });
const welcome = user('Pracujesz w ClearLOCH.\nLOCH duo.abc01234. Twój identyfikator to fable_abc01234.');
function output(id, input, out, model = 'claude-fable-5-2') {
  return {
    type: 'assistant',
    message: {
      id,
      model,
      usage: {
        input_tokens: input,
        output_tokens: out,
        cache_creation_input_tokens: 10000,
        cache_read_input_tokens: 30000,
      },
    },
  };
}

test('Claude meters a streaming message once and uses only the last input for context', async (t) => {
  const { read, seed } = fixture(t);
  seed(
    welcome,
    output('a', 10000, 50),
    output('a', 10000, 100),
    output('a', 10000, 100),
    output('b', 210000, 200),
    { ...output('side', 500000, 42), isSidechain: true },
    output('synthetic', 15000, 90, '<synthetic>'),
    output('invalid', -1, 50),
  );
  const expected = {
    tokens: 300300,
    kind: 'total',
    contextUsed: 250000,
    contextLimit: 1000000,
    remaining: 75,
    estimated: true,
  };
  assert.deepEqual(await Promise.all([read(), read()]), [expected, expected]);
});

test('Claude ignores other rooms, peers, nested starts and later mentions of a LOCH header', async (t) => {
  const { read, seed, start } = fixture(t);
  seed(user('Work in ClearLOCH.\nLOCH duo.ffffffff. Your agent ID is claude.'), output('wrong', 500000, 10));
  seed(
    user('Work in ClearLOCH.\nLOCH duo.abc01234. Your agent ID is claude2.\nPeers: claude.'),
    output('other', 7000, 37, 'unknown'),
  );
  seed(user('Ordinary session'), welcome, output('late', 500000, 10));
  seed({ ...welcome, isSidechain: true }, output('nested', 500000, 10));
  assert.equal(await read(), null);
  assert.equal(await read('codex'), null);
  assert.equal(await read('claude2', room, start - 300000), null);
  assert.deepEqual(await read('claude2'), {
    tokens: 47037,
    kind: 'total',
    contextUsed: 47000,
    contextLimit: null,
    remaining: null,
    estimated: true,
  });
});

test('Claude incremental reads handle partial lines, message growth and context compaction', async (t) => {
  const { read, seed, start } = fixture(t);
  let now = start;
  t.mock.method(Date, 'now', () => now);
  const file = seed(welcome, output('step', 60000, 12));
  assert.equal((await read()).tokens, 100012);
  appendFileSync(file, JSON.stringify(output('step', 60000, 100)));
  now += 3000;
  assert.equal((await read()).tokens, 100012);
  appendFileSync(file, '\n' + encode([{ type: 'system', subtype: 'compact_boundary' }]));
  now += 3000;
  const after = await read();
  assert.equal(after.tokens, 100100);
  assert.equal(after.contextUsed, null);
  assert.equal(after.remaining, null);
  appendFileSync(file, encode([output('next', 10000, 20)]));
  now += 3000;
  assert.equal((await read()).remaining, 95);
});
