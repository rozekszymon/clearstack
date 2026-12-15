import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { browseFolders } from './folders.mjs';
import { makeApp } from './server.mjs';

async function fixture(t) {
  const tmp = await realpath(os.tmpdir());
  const dir = await mkdtemp(path.join(tmp, 'clear-loch-folder-'));
  t.after(async () => {
    assert.equal(path.dirname(await realpath(dir)), tmp);
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}

test('default folder is home, shortcuts are local, roots can be browsed but not imported', async () => {
  const home = await browseFolders();
  assert.equal(home.path, await realpath(os.homedir()));
  assert.equal((await browseFolders('')).path, home.path);
  assert.equal(home.separator, path.sep);
  assert.equal(home.shortcuts.find((item) => item.name === 'Dom').path, home.path);
  for (const link of home.shortcuts) {
    assert.ok(path.isAbsolute(link.path));
    assert.doesNotMatch(link.path, /^[\\/]{2}/);
  }
  const root = path.parse(home.path).root;
  assert.ok(home.shortcuts.some((item) => item.path === root));
  const drive = await browseFolders(root);
  assert.equal(drive.parent, null);
  assert.equal(drive.selectable, false);
});

test('one level, names only, natural order, paths with spaces and non-ASCII characters', async (t) => {
  const dir = await fixture(t);
  const child = path.join(dir, 'Żółć & test');
  await mkdir(path.join(child, 'nested'), { recursive: true });
  await mkdir(path.join(dir, 'app10'));
  await mkdir(path.join(dir, 'app2'));
  await writeFile(path.join(dir, 'do-not-list.txt'), 'private');
  const view = await browseFolders(dir);
  assert.deepEqual(view.entries, ['app2', 'app10', 'Żółć & test']);
  assert.equal(view.selectable, true);
  const nested = await browseFolders(child + path.sep);
  assert.equal(nested.path, child);
  assert.equal(nested.parent, dir);
  assert.deepEqual(nested.entries, ['nested']);
});

test('links are excluded from the list and blocked at any depth', async (t) => {
  const dir = await fixture(t);
  const target = path.join(dir, 'real');
  const link = path.join(dir, 'linked');
  await mkdir(path.join(target, 'nested'), { recursive: true });
  try {
    await symlink(target, link, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('Link creation is not permitted in this environment');
    throw error;
  }
  assert.deepEqual((await browseFolders(dir)).entries, ['real']);
  await assert.rejects(browseFolders(link), RangeError);
  await assert.rejects(browseFolders(path.join(link, 'nested')), RangeError);
});

test('file paths, device paths and UNC shares are rejected', async (t) => {
  const dir = await fixture(t);
  const file = path.join(dir, 'file');
  await writeFile(file, 'private');
  for (const invalid of [
    null,
    27,
    {},
    [],
    '.',
    '..',
    '\0',
    dir + '\n',
    file,
    '//host/share',
    '\\\\host\\share',
    '\\\\?\\C:\\',
    '\\\\.\\C:\\',
  ]) {
    await assert.rejects(browseFolders(invalid), RangeError);
  }
  if (process.platform === 'win32') {
    for (const invalid of ['C:', '\\Windows', 'C:\\NUL', file + ':stream', dir + '.']) {
      await assert.rejects(browseFolders(invalid), RangeError);
    }
  }
});

test('folder API requires a valid token and same origin and never imports or starts an agent', async (t) => {
  const home = await fixture(t);
  const dir = path.join(home, 'project');
  await mkdir(dir);
  const server = await makeApp({ home, testing: true, load: async () => [], spawn: () => assert.fail() });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const page = await (await fetch(origin)).text();
  const token = page.match(/name="session" content="([a-f0-9]{64})"/)[1];
  const call = (name, data, headers = {}) =>
    fetch(origin + '/api/' + name, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-loch-token': token, ...headers },
      body: JSON.stringify(data),
    });
  assert.equal((await call('folders', {}, { 'x-loch-token': '' })).status, 403);
  assert.equal((await call('folders', {}, { origin: 'https://example.org' })).status, 403);
  assert.equal((await call('folders', { path: 'relative' })).status, 400);
  assert.equal((await (await call('folders', { path: dir })).json()).path, dir);
  const meta = await (await call('init', {})).json();
  assert.equal(meta.folderBrowser, true);
  assert.deepEqual(meta.projects, []);
});
