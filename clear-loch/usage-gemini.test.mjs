import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { geminiMeter } from './usage-gemini.mjs';

const row = (id, output = 7, accounting = []) => {
  const counters = [8, 77, 16, 0x80, 1, 24, output, 32, 2, 40, 50, 72, 4, 80, 3, 90, 1, id];
  const model = [34, counters.length, ...counters];
  if (accounting.length) model.push(74, accounting.length + 2, 82, accounting.length, ...accounting);
  return Buffer.from([18, 1, 5, 10, model.length, ...model]);
};
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'loch-agy-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const seed = (first, rows) => {
    const db = new DatabaseSync(join(dir, randomUUID() + '.db'));
    try {
      db.exec(
        'CREATE TABLE steps(idx INTEGER PRIMARY KEY, step_type INTEGER, step_payload BLOB);' +
          'CREATE TABLE gen_metadata(idx INTEGER PRIMARY KEY, data BLOB)',
      );
      const step = db.prepare('INSERT INTO steps VALUES (?,14,?)');
      step.run(0, Buffer.from(first));
      step.run(1, Buffer.from('LOCH duo.1234abcd. Your agent ID is gemini_1234abcd.'));
      const insert = db.prepare('INSERT INTO gen_metadata(data) VALUES (?)');
      for (const data of rows) insert.run(data);
    } finally {
      db.close();
    }
  };
  return { seed, read: geminiMeter(dir), dir };
}
test('agy counts matching initial LOCH headers in both languages and deduplicates responses', async (t) => {
  const { seed, read, dir } = fixture(t);
  const pl = 'LOCH duo.1234abcd. Twój identyfikator to gemini_1234abcd.';
  seed(pl, [row(1), row(2)]);
  seed('LOCH duo.1234abcd. Your agent ID is gemini2_1234abcd. Other agents: gemini_1234abcd.', [row(3)]);
  seed('LOCH duo.5555abcd. Your agent ID is gemini_5555abcd.', [row(4)]);
  seed('Unrelated', [Buffer.from('bad')]);
  assert.deepEqual(await read('1234abcd', 'gemini'), {
    tokens: 374,
    kind: 'total',
    estimated: true,
    lastInput: 180,
    contextUsed: 180,
    contextLimit: null,
    remaining: null,
  });
  assert.equal((await read('1234abcd', 'gemini2')).tokens, 187);
  assert.equal(await read('1234abcd', 'gemini3'), null);
  assert.equal(await read('1234abcd', 'codex'), null);
  assert.equal(await read('1234abc.', 'gemini'), null);
  seed(pl, [row(2), row(5)]);
  assert.equal((await read('1234abcd', 'gemini')).tokens, 374);
  const merged = await geminiMeter(dir)('1234abcd', 'gemini');
  assert.equal(merged.tokens, 561);
  assert.equal(merged.contextUsed, null);
});
test('ordinary projects use short Gemini IDs and isolate each slot and room', async (t) => {
  const { seed, read } = fixture(t);
  seed('LOCH duo.1234abcd. Your agent ID is gemini.\nOther agents in this room are gemini2.', [row(1)]);
  seed('LOCH duo.1234abcd. Twój identyfikator to gemini2.', [row(2), row(3)]);
  seed('LOCH duo.fedc4321. Your agent ID is gemini.', [row(4)]);
  seed('LOCH duo.1234abcd. Your agent ID is gemini_fedc4321.', [row(5)]);
  assert.equal((await read('1234abcd', 'gemini')).tokens, 187);
  assert.equal((await read('1234abcd', 'gemini2')).tokens, 374);
  assert.equal(await read('1234abcd', 'gemini3'), null);
});
test('agy context uses the last generation budget and counts cached input once', async (t) => {
  const { seed, read } = fixture(t);
  const en = 'LOCH duo.1234abcd. Your agent ID is ';
  seed(en + 'gemini_1234abcd.', [row(3, 7, [8, 100, 32, 120]), row(4, 7, [8, 200, 1, 32, 144, 3])]);
  seed(en + 'gemini2_1234abcd.', [row(5, 7, [8, 121, 32, 120])]);
  assert.deepEqual(await read('1234abcd', 'gemini'), {
    tokens: 374,
    kind: 'total',
    estimated: true,
    lastInput: 180,
    contextUsed: 200,
    contextLimit: 400,
    remaining: 50,
  });
  const invalid = await read('1234abcd', 'gemini2');
  assert.equal(invalid.contextUsed, 180);
  assert.equal(invalid.contextLimit, null);
  assert.equal(invalid.remaining, null);
});
test('agy avoids reporting incompatible or incomplete counters', async (t) => {
  const { seed, read } = fixture(t);
  seed('LOCH duo.1234abcd. Your agent ID is gemini_1234abcd.', [row(1), row(2, 53)]);
  seed('LOCH duo.1234abcd. Your agent ID is gemini2_1234abcd.', [Buffer.from([10, 250])]);
  assert.equal(await read('1234abcd', 'gemini'), null);
  assert.equal(await read('1234abcd', 'gemini2'), null);
});
