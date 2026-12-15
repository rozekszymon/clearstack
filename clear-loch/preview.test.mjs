import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { previewInfo, previewImage, previewList } from './preview.mjs';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const webp = Buffer.from('RIFF1234WEBPVP8L');
const jpg = Buffer.from('ffd8ffe000104a46494600010100ffd9', 'hex');

function session(t) {
  const tmp = fs.realpathSync.native(os.tmpdir());
  const root = fs.mkdtempSync(path.join(tmp, 'loch-preview-'));
  const dir = path.join(root, 'sesja ze spacją');
  fs.mkdirSync(dir);
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync.native(root)), tmp);
    fs.rmSync(root, { recursive: true, force: true });
  });
  return dir;
}

test('no file produces no feed entry, only valid files of selected agents are returned', (t) => {
  const dir = session(t);
  const team = ['codex', 'claude', 'gemini'];
  assert.ok(previewInfo(dir, 'codex').includes(path.join(dir, 'preview-codex.png')));
  assert.deepEqual(previewList(dir, team), []);
  assert.throws(() => previewImage(dir, 'claude'), RangeError);
  fs.writeFileSync(path.join(dir, 'preview-claude.png'), png);
  fs.writeFileSync(path.join(dir, 'preview-gemini.webp'), webp);
  fs.writeFileSync(path.join(dir, 'preview-copilot.jpg'), jpg);
  fs.writeFileSync(path.join(dir, 'preview-codex.png'), jpg);
  const list = previewList(dir, team);
  assert.deepEqual(
    list.map((r) => r.agent),
    ['claude', 'gemini'],
  );
  assert.deepEqual(previewList(dir, team), list);
  assert.deepEqual(previewImage(dir, 'claude'), {
    name: 'preview-claude.png',
    version: list[0].version,
    data: png.toString('base64'),
  });
  assert.throws(() => previewImage(dir, 'codex'), RangeError);
});

test('newest format wins and version changes with modification time or size', (t) => {
  const dir = session(t);
  const old = path.join(dir, 'preview-codex.jpg');
  const newer = path.join(dir, 'preview-codex.png');
  fs.writeFileSync(old, jpg);
  fs.writeFileSync(newer, png);
  fs.utimesSync(old, 10, 10);
  assert.equal(previewImage(dir, 'codex').name, 'preview-codex.png');
  fs.utimesSync(newer, 5, 5);
  const first = previewImage(dir, 'codex');
  assert.equal(first.name, 'preview-codex.jpg');
  fs.utimesSync(old, 11, 11);
  const second = previewImage(dir, 'codex');
  assert.notEqual(first.version, second.version);
  fs.appendFileSync(old, 'x');
  fs.utimesSync(old, 11, 11);
  assert.notEqual(second.version, previewImage(dir, 'codex').version);
});

test('rejects oversized, linked and out-of-scope paths', (t) => {
  const dir = session(t);
  const outside = path.join(dir, '..', 'other.png');
  const file = path.join(dir, 'preview-codex.png');
  fs.writeFileSync(outside, png);
  fs.linkSync(outside, file);
  assert.deepEqual(previewList(dir, ['codex']), []);
  assert.throws(() => previewImage(dir, 'codex'), RangeError);
  const tooLarge = path.join(dir, 'preview-claude.jpg');
  fs.writeFileSync(tooLarge, jpg);
  fs.truncateSync(tooLarge, 10 * 1024 * 1024 + 1);
  assert.throws(() => previewImage(dir, 'claude'), RangeError);
  for (const name of ['../other', '..', 'invalid/agent', 'bad\\test', 'a\nxyz', null]) {
    assert.throws(() => previewInfo(dir, name), RangeError);
    assert.throws(() => previewImage(dir, name), RangeError);
  }
  const linked = path.join(dir, '..', 'alias');
  fs.writeFileSync(path.join(dir, 'preview-gemini.webp'), webp);
  fs.symlinkSync(dir, linked, process.platform === 'win32' ? 'junction' : 'dir');
  assert.deepEqual(previewList(linked, ['gemini']), []);
  assert.throws(() => previewImage(linked, 'gemini'), RangeError);
});
