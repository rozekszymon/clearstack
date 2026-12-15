import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { createLochStatus, lochAllowed } from './loch.mjs';

const repo = resolve('different worktree', 'example-project');
const demo = { id: 'bca13fd4', updated: 1797300000000, members: [{ id: 'codex2', status: 'working' }] };
const offline = { available: false, rooms: [] };
const html = (token) => new Response('<meta name="session" content="' + token + '" />');

// All requests are intercepted in memory. Never contact an installed dashboard.
function fixture(override = () => {}) {
  const calls = [];
  let time = 0;
  const request = async (url, options) => {
    const { port, pathname } = new URL(url);
    const token = (port === '4802' ? 'a' : 'b').repeat(64);
    calls.push({ url, options });
    const changed = override(port, pathname);
    if (changed) return changed;
    if (pathname === '/health') return Response.json({ app: 'clear-loch', testing: false });
    if (pathname === '/') return html(token);
    return Response.json({ matched: true, rooms: [demo] });
  };
  const read = createLochStatus(repo, { request, now: () => time });
  return { calls, read, advance(ms) { time += ms; } };
}

test('only local, live ClearMap requests may query LOCH, even with a spoofed Host', () => {
  const request = (remoteAddress) => ({ socket: { remoteAddress }, headers: { host: 'localhost' } });
  const local = request('127.0.0.1');
  assert.equal(lochAllowed(local, false, false), true);
  assert.equal(lochAllowed(local, true, false), false);
  assert.equal(lochAllowed(local, false, 'export.html'), false);
  assert.equal(lochAllowed(request('192.168.10.2'), false, false), false);
  assert.equal(lochAllowed({}, false, false), false);
  assert.throws(() => createLochStatus('../other'), /absolute/);
});

test('exact worktree only, verified port, scoped token, one short deadline and no redirects', async () => {
  const { read, calls } = fixture();
  assert.deepEqual(await read({ repo: 'other' }), { available: true, matched: true, port: 4802, rooms: [demo] });
  const origin = 'http://127.0.0.1:4802';
  assert.deepEqual(calls.map((c) => c.url), [origin + '/health', origin + '/', origin + '/api/overview']);
  const signal = calls[0].options.signal;
  assert(signal instanceof AbortSignal);
  for (const { options } of calls) {
    assert.equal(options.signal, signal);
    assert.equal(options.redirect, 'error');
  }
  for (const { options } of calls.slice(0, 2)) {
    assert.equal(options.body, undefined);
    assert.equal(options.headers, undefined);
  }
  const { options } = calls[2];
  assert.equal(options.method, 'POST');
  assert.deepEqual(JSON.parse(options.body), { repo });
  assert.deepEqual(options.headers, {
    Origin: origin, 'Content-Type': 'application/json', 'X-Loch-Token': 'a'.repeat(64),
  });
});

test('fallback uses its own credentials, but an unmatched project never triggers fallback', async () => {
  const fallback = fixture((port, path) => {
    if (port === '4802' && path === '/api/overview') return new Response(null, { status: 404 });
  });
  assert.deepEqual(await fallback.read(), { available: true, matched: true, port: 4801, rooms: [demo] });
  assert.equal(fallback.calls.at(-1).options.headers['X-Loch-Token'], 'b'.repeat(64));
  assert.equal(fallback.calls.at(-1).options.headers.Origin, 'http://127.0.0.1:4801');
  const other = fixture((_, path) =>
    path === '/api/overview' && Response.json({ matched: false, rooms: [demo] }));
  assert.deepEqual(await other.read(), { available: true, matched: false, port: 4802, rooms: [] });
  assert.equal(other.calls.length, 3);
});

test('unverified, redirected, testing or unauthenticated services never receive a path', async () => {
  for (const change of [
    () => { throw new Error('private connection error'); },
    () => new Response(null, { status: 302 }),
    () => Response.json({ app: 'other', testing: false }),
    () => Response.json({ app: 'clear-loch', testing: true }),
    () => Response.json({ app: 'clear-loch' }),
    (_, path) => path === '/' && html('bad'),
    (_, path) => path === '/' && Response.redirect('http://127.0.0.1:7777/'),
  ]) {
    const { read, calls } = fixture(change);
    assert.deepEqual(await read(), offline);
    assert(calls.every(({ options }) => !options.body && !options.headers));
  }
});

test('project only permitted room and member fields, reject malformed envelopes', async () => {
  const data = {
    matched: true, project: repo, session: 'secret',
    rooms: [
      null, { ...demo, id: 'not/an/id' }, { ...demo, updated: 'today' }, { ...demo, members: {} },
      { ...demo, title: 'private task', members: [
        { ...demo.members[0], reason: 'sensitive command', prompt: 'private' },
        { id: 'claude', status: 'draft', path: repo }, { id: 'gemini', status: 'quota' },
        { id: 'copilot8', status: 'review' }, { id: 'unsafe', status: 'working' },
        { id: 'claude', status: '<script>' }, null,
      ] },
    ],
  };
  const overview = (body) => fixture((_, path) => path === '/api/overview' && Response.json(body)).read();
  assert.deepEqual(await overview(data), {
    available: true, matched: true, port: 4802,
    rooms: [{ ...demo, members: [
      ...demo.members, { id: 'claude', status: 'draft' }, { id: 'gemini', status: 'quota' },
      { id: 'copilot8', status: 'review' },
    ] }],
  });
  for (const value of [null, { matched: 'true', rooms: [] }, { matched: true }, { rooms: 'secret' }])
    assert.deepEqual(await overview(value), offline);
});

test('concurrent callers share one lookup; both successful and offline results expire at four seconds', async () => {
  for (const unavailable of [true, false]) {
    const { read, calls, advance } = fixture(() => {
      if (unavailable) throw new Error('unavailable');
    });
    const [a, b] = await Promise.all([read(), read()]);
    assert.equal(a, b);
    const count = unavailable ? 2 : 3;
    assert.equal(calls.length, count);
    advance(3999);
    assert.equal(await read(), a);
    assert.equal(calls.length, count);
    advance(1);
    await Promise.all([read(), read()]);
    assert.equal(calls.length, 2 * count);
  }
});
