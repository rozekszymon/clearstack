// Connect to the local Codex CLI over stdio. One process per turn, with the
// thread id retained by ClearMap for subsequent turns in this server session.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';

function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

function command() {
  const { CLEARMAP_CODEX_BIN, APPDATA } = process.env;
  if (CLEARMAP_CODEX_BIN) return [CLEARMAP_CODEX_BIN];
  // On Windows npm installs a .cmd shim. Use its JS entry point without a shell.
  if (process.platform === 'win32' && APPDATA) {
    const cli = path.join(APPDATA, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (existsSync(cli)) return [process.execPath, cli];
  }
  return ['codex'];
}

export async function codexTurn({ repo, prompt, instructions, images = [], thread, remember,
  signal, send, approve, probe = false, executable = command() }) {
  signal.throwIfAborted();
  const [bin, ...args] = executable;
  const env = { ...process.env };
  for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) delete env[key];
  const child = spawn(bin, [...args, 'app-server', '--listen', 'stdio://'], {
    cwd: repo, windowsHide: true, env, stdio: ['pipe', 'pipe', 'ignore'],
  });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const pending = new Map(), streamed = new Set(), edits = new Map();
  let next = 0, turnId, finished = false, steps = 0, lastUsage;
  const started = Date.now();
  const done = deferred();
  // An early process failure may precede the response to initialize.
  done.promise.catch(() => {});
  function write(message) {
    if (!child.stdin.destroyed && !finished) child.stdin.write(JSON.stringify(message) + '\n');
  }
  function rpc(method, params) {
    const id = ++next;
    const waiter = deferred();
    const timer = setTimeout(() => fail(new Error('Codex timeout: ' + method)), 45000);
    pending.set(id, { ...waiter, timer });
    write({ id, method, params });
    return waiter.promise;
  }
  function fail(error) {
    if (finished) return;
    finished = true;
    for (const req of pending.values()) { clearTimeout(req.timer); req.reject(error); }
    pending.clear();
    done.reject(error);
  }
  function cancel() {
    if (turnId) write({ id: ++next, method: 'turn/interrupt', params: { threadId: thread, turnId } });
    fail(new Error('Stopped.'));
  }
  signal.addEventListener('abort', cancel, { once: true });
  child.once('error', e => fail(new Error('Could not launch Codex CLI: ' + e.message)));
  child.stdin.on('error', fail);
  child.once('close', code => fail(new Error('Codex exited (' + code + '). Check codex login status.')));
  async function request(id, method, p) {
    const command = method === 'item/commandExecution/requestApproval';
    const patch = method === 'item/fileChange/requestApproval';
    if (command || patch) {
      const detail = command ? p.command : (edits.get(p.itemId) || p.grantRoot);
      const accepted = p.threadId === thread && detail && await approve({
        name: command ? 'Codex · command' : 'Codex · files',
        detail: [p.cwd, detail, p.grantRoot].filter(Boolean).join('\n'), why: p.reason || '',
      });
      write({ id, result: { decision: accepted ? 'accept' : 'decline' } });
    } else if (method === 'item/permissions/requestApproval') {
      write({ id, result: { permissions: {}, scope: 'turn' } });
    } else {
      write({ id, error: { code: -32601, message: 'Unsupported ClearMap request: ' + method } });
    }
  }
  lines.on('line', line => {
    if (finished) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return fail(new Error('Invalid Codex RPC message')); }
    const { id, method, params: p = {} } = msg;
    if (id != null && method) { request(id, method, p).catch(fail); return; }
    if (id != null) {
      const req = pending.get(id);
      if (!req) return;
      clearTimeout(req.timer); pending.delete(id);
      if (msg.error) req.reject(new Error(msg.error.message)); else req.resolve(msg.result);
      return;
    }
    if (!thread || p.threadId !== thread) return;
    if (method === 'turn/started') turnId = p.turn.id;
    if (turnId && p.turnId && p.turnId !== turnId) return;
    const item = p.item;
    if (method === 'item/started' && item.type === 'agentMessage') send({ type: 'turn' });
    if (method === 'item/started' && item.type === 'commandExecution') {
      steps++; send({ type: 'tool', name: 'Codex', detail: item.command });
    }
    if (method === 'item/started' && item.type === 'fileChange') {
      const detail = item.changes.map(c => c.path).join('\n');
      edits.set(item.id, detail); steps++; send({ type: 'tool', name: 'Codex', detail, edit: true });
    }
    if (method === 'item/agentMessage/delta') {
      streamed.add(p.itemId); send({ type: 'text', text: p.delta });
    }
    if (method === 'item/completed' && item.type === 'agentMessage' && !streamed.has(item.id)) {
      send({ type: 'text', text: item.text });
    }
    if (method === 'thread/tokenUsage/updated') lastUsage = p.tokenUsage?.last;
    if (method === 'turn/completed' && (!turnId || p.turn.id === turnId)) {
      if (p.turn.status !== 'completed') fail(new Error(p.turn.error?.message || p.turn.status));
      else done.resolve();
    }
  });
  try {
    await rpc('initialize', { clientInfo: { name: 'clearmap', title: 'ClearMap', version: '0.2.0' } });
    write({ method: 'initialized', params: {} });
    if (probe) {
      const result = await rpc('account/read', { refreshToken: false });
      return { signedIn: !!result.account, type: result.account?.type };
    }
    const opts = { cwd: repo, approvalPolicy: 'untrusted', sandbox: 'workspace-write', developerInstructions: instructions };
    const info = await (thread ? rpc('thread/resume', { ...opts, threadId: thread }) : rpc('thread/start', opts));
    thread = info.thread.id;
    remember(thread);
    const input = [{ type: 'text', text: prompt, text_elements: [] }, ...images.map(path => ({ type: 'localImage', path }))];
    const result = await rpc('turn/start', { threadId: thread, input });
    turnId = result.turn.id;
    await done.promise;
    const tokens = lastUsage?.totalTokens ?? 0;
    send({ type: 'usage', turns: steps + 1, seconds: Math.round((Date.now() - started) / 1000),
      tokens, fresh: Math.max(0, tokens - (lastUsage?.cachedInputTokens || 0)) });
  } finally {
    finished = true;
    for (const req of pending.values()) clearTimeout(req.timer);
    signal.removeEventListener('abort', cancel);
    lines.close();
    child.stdin.end();
    const timer = setTimeout(() => child.kill(), 2000);
    timer.unref();
    child.once('close', () => clearTimeout(timer));
  }
}
