import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { saveNoteImages } from './note-images.mjs';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const jpg = Buffer.concat([Buffer.from('ffd8ff', 'hex'), Buffer.alloc(40)]).toString('base64');
const webp = Buffer.from('RIFF1234WEBPVP8L' + 'x'.repeat(32)).toString('base64');

async function fixture(t) {
  const base = await fs.realpath(tmpdir());
  const tmp = await fs.mkdtemp(path.join(base, 'loch-note-'));
  const dir = path.join(tmp, 'pokój testowy');
  await fs.mkdir(dir);
  t.after(async () => {
    assert.equal(path.dirname(await fs.realpath(tmp)), base);
    await fs.rm(tmp, { recursive: true, force: true });
  });
  return { dir, tmp };
}

test('live images retain order and bytes, concurrent batches use distinct private files', async (t) => {
  const { dir } = await fixture(t);
  const batch = [png, jpg, webp];
  const paths = (await Promise.all([saveNoteImages(dir, batch), saveNoteImages(dir, batch)])).flat();
  assert.equal(new Set(paths).size, 6);
  for (const [i, file] of paths.entries()) {
    assert(path.isAbsolute(file));
    assert.equal(path.dirname(file), dir);
    assert.match(path.basename(file), /^note-[a-f0-9]{32}\.(png|webp|jpg)$/);
    assert.equal(path.extname(file), ['.png', '.jpg', '.webp'][i % 3]);
    assert.equal(await fs.readFile(file, 'base64'), batch[i % 3]);
    if (process.platform !== 'win32') assert.equal((await fs.stat(file)).mode & 0o077, 0);
  }
});

test('an empty, invalid or oversized batch fails before creating files', async (t) => {
  const { dir } = await fixture(t);
  const opened = t.mock.method(fs, 'open');
  const image = (size) => {
    const bytes = Buffer.alloc(size);
    Buffer.from(png, 'base64').copy(bytes);
    return bytes.toString('base64');
  };
  for (const batch of [
    [],
    null,
    [png, 'broken'],
    Array(9).fill(png),
    [image(10 * 1024 ** 2 + 1)],
    Array(4).fill(image(8 * 1024 ** 2 + 1)),
  ]) {
    await assert.rejects(saveNoteImages(dir, batch), RangeError);
  }
  assert.equal(opened.mock.callCount(), 0);
  assert.deepEqual(await fs.readdir(dir), []);
});

test('rejects nonlocal, missing and redirected room paths including linked parents', async (t) => {
  const { dir, tmp } = await fixture(t);
  const alias = path.join(tmp, 'alias');
  const sub = path.join(dir, 'child');
  await fs.mkdir(sub);
  await fs.symlink(dir, alias, process.platform === 'win32' ? 'junction' : 'dir');
  for (const candidate of ['room', path.join(tmp, 'missing'), alias, path.join(alias, 'child')]) {
    await assert.rejects(saveNoteImages(candidate, [png]), RangeError);
  }
  assert.deepEqual(await fs.readdir(dir), ['child']);
  assert.deepEqual(await fs.readdir(sub), []);
});

test('exclusive open leaves a colliding link untouched and rolls back only this batch', async (t) => {
  const { dir, tmp } = await fixture(t);
  const outside = path.join(tmp, 'outside.png');
  await fs.writeFile(outside, 'unchanged');
  const open = fs.open;
  let attempt = 0,
    collision;
  t.mock.method(fs, 'open', async (file, flags, mode) => {
    if (++attempt === 2) {
      collision = file;
      await fs.link(outside, file);
    }
    return open(file, flags, mode);
  });
  await assert.rejects(saveNoteImages(dir, [png, jpg]), RangeError);
  assert.equal(attempt, 2);
  assert.deepEqual(await fs.readdir(dir), [path.basename(collision)]);
  assert.equal(await fs.readFile(outside, 'utf8'), 'unchanged');
});

test('a failed write removes partial files but preserves earlier attachments', async (t) => {
  const { dir } = await fixture(t);
  const [previous] = await saveNoteImages(dir, [png]);
  const open = fs.open;
  let attempt = 0;
  t.mock.method(fs, 'open', async (...args) => {
    const handle = await open(...args);
    if (++attempt === 2)
      handle.writeFile = async () => {
        await handle.write('partial');
        throw Error('simulated disk full');
      };
    return handle;
  });
  await assert.rejects(saveNoteImages(dir, [jpg, webp]), RangeError);
  assert.equal(attempt, 2);
  assert.deepEqual(await fs.readdir(dir), [path.basename(previous)]);
});
