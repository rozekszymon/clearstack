// Friends see each other's current work without a server. Every person publishes one small encrypted
// status in a secret gist of their own GitHub account. The invite holds the gist ID and the key.
// Nothing here can start, stop or answer an agent.
import { execFile } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { check, uid } from './projects.mjs';

const fileName = 'clear-loch-status.json';
const gistId = /^[a-f0-9]{20,40}$/;
const invite = /^LOCH1\.([a-f0-9]{20,40})\.([A-Za-z0-9_-]{43})$/;
const limit = 64 * 1024;
const minute = 60000;
export const states = ['working', 'waiting', 'open', 'done'];

export function seal(status, key, gist) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('clear-loch:1:' + gist)); // A copy in another gist does not open.
  const data = Buffer.concat([cipher.update(JSON.stringify(status), 'utf8'), cipher.final()]);
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  });
}
export function unseal(content, key, gist) {
  const box = JSON.parse(content);
  const tag = Buffer.from(box.tag, 'base64');
  if (box.v !== 1 || tag.length !== 16) throw Error('format');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'), { authTagLength: 16 });
  decipher.setAAD(Buffer.from('clear-loch:1:' + gist));
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(box.data, 'base64')), decipher.final()]).toString('utf8'));
}

const line = (value, max) =>
  typeof value === 'string' ? value.replace(/[\0-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : '';
// A friend's file is untrusted input. Keep known fields and short text only.
export function readStatus(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || !Number.isSafeInteger(raw.at)) throw Error('format');
  return {
    at: Math.min(raw.at, now),
    name: line(raw.name, 40),
    off: raw.off === true,
    work: (Array.isArray(raw.work) ? raw.work : []).slice(0, 16).map((w) => ({
      since: Number.isSafeInteger(w?.since) ? Math.min(w.since, now) : 0,
      project: line(w?.project, 80),
      title: line(w?.title, 100),
      stage: line(w?.stage, 60),
      agents: (Array.isArray(w?.agents) ? w.agents : []).slice(0, 8).flatMap((a) =>
        /^(codex|claude|gemini|copilot)[2-8]?$/.test(a?.id) && states.includes(a.state) ? [{ id: a.id, state: a.state }] : [],
      ),
    })),
  };
}

// The key never reaches a command line. The body goes through stdin.
export function github(method, url, input) {
  return new Promise((resolve, reject) => {
    const args = ['api', '--hostname', 'github.com', '-X', method, url, ...(input ? ['--input', '-'] : [])];
    const child = execFile(
      'gh',
      args,
      { windowsHide: true, timeout: 20000, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, GH_PROMPT_DISABLED: '1' } },
      (error, stdout, stderr) => {
        if (!error) {
          try {
            return resolve(stdout.trim() ? JSON.parse(stdout) : {});
          } catch {
            return reject(new RangeError('GitHub nie odpowiedział. Spróbuj ponownie za chwilę.'));
          }
        }
        const said = String(stderr) + String(stdout);
        reject(
          new RangeError(
            error.code === 'ENOENT'
              ? 'Zainstaluj GitHub CLI (cli.github.com) i zaloguj się poleceniem gh auth login.'
              : /auth login|HTTP 401/.test(said)
                ? 'Zaloguj się w terminalu poleceniem gh auth login.'
                : /HTTP 404/.test(said) && method === 'GET'
                  ? 'Ten kod już nie działa. Poproś o nowy.'
                  : /HTTP 40[34]|scope/.test(said)
                    ? 'GitHub CLI nie ma dostępu do gistów. Uruchom gh auth refresh -s gist.'
                    : 'GitHub nie odpowiedział. Spróbuj ponownie za chwilę.',
          ),
        );
      },
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input ? JSON.stringify(input) : '');
  });
}

export class Friends {
  #busy = null;
  #sent = { text: '', at: 0 };
  #read = 0;
  #seen = new Map();
  // snapshot(projects) describes current work. Names appear only for the listed projects.
  constructor({ home, snapshot, api = github, now = Date.now }) {
    Object.assign(this, { snapshot, api, now, error: '' });
    this.file = path.join(home, 'friends.json');
    this.data = fs.existsSync(this.file)
      ? JSON.parse(fs.readFileSync(this.file, 'utf8'))
      : { sharing: false, name: '', gist: '', key: '', projects: [], friends: [] };
  }
  save() {
    const tmp = this.file + '.' + uid() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
  view() {
    const { sharing, name, gist, key, projects, friends } = this.data;
    return {
      sharing,
      name,
      projects,
      error: this.error,
      code: sharing && gist ? 'LOCH1.' + gist + '.' + key : '',
      mine: this.status(),
      friends: friends.map((f) => ({ id: f.id, name: f.name, ...this.#seen.get(f.id) })),
      now: this.now(),
    };
  }
  status() {
    return { name: this.data.name, work: this.snapshot(this.data.projects) };
  }
  async publish(status) {
    const { gist, key } = this.data;
    const content = seal({ at: this.now(), ...status }, Buffer.from(key, 'base64url'), gist);
    await this.api('PATCH', 'gists/' + gist, { files: { [fileName]: { content } } });
  }
  async create() {
    const made = await this.api('POST', 'gists', {
      description: 'ClearLOCH status (encrypted)',
      public: false,
      files: { [fileName]: { content: '{}' } },
    });
    check(gistId.test(made?.id), 'GitHub nie odpowiedział. Spróbuj ponownie za chwilę.');
    Object.assign(this.data, { gist: made.id, key: randomBytes(32).toString('base64url') });
    this.#sent = { text: '', at: 0 };
  }
  async discard(gist) {
    // The old gist holds nothing readable without its key, so a failed delete is not an emergency.
    if (gist) await this.api('DELETE', 'gists/' + gist).catch(() => (this.error = 'Usuń stary gist ręcznie na GitHubie.'));
  }
  async act({ op, name, code, id, projects }) {
    await this.#busy;
    if (op === 'share') {
      name = line(name, 40);
      check(name, 'Podaj nazwę, którą zobaczą znajomi.');
      this.data.name = name;
      if (!this.data.gist) await this.create();
      this.data.sharing = true;
      this.save();
      await this.tick(true);
    } else if (op === 'hide') {
      this.data.sharing = false;
      this.save();
      this.#sent = { text: '', at: 0 };
      await this.publish({ name: this.data.name, off: true, work: [] });
    } else if (op === 'renew') {
      check(this.data.sharing, 'Najpierw włącz udostępnianie.');
      const old = this.data.gist;
      await this.create();
      this.save();
      this.error = '';
      await this.discard(old);
      await this.tick(true);
    } else if (op === 'projects') {
      check(Array.isArray(projects) && projects.length <= 100 && projects.every((p) => /^[a-f0-9]{8}$/.test(p)));
      this.data.projects = projects;
      this.save();
      if (this.data.sharing) await this.tick(true);
    } else if (op === 'add') {
      const [, gist, key] = invite.exec(typeof code === 'string' ? code.trim() : '') || [];
      check(gist, 'To nie jest kod znajomego z ClearLOCH.');
      check(gist !== this.data.gist, 'To Twój własny kod.');
      check(!this.data.friends.some((f) => f.gist === gist), 'Ten znajomy jest już na liście.');
      check(this.data.friends.length < 30, 'Możesz dodać do 30 znajomych.');
      const friend = { id: uid(), name: '', gist, key };
      const seen = await this.fetch(friend);
      check(!seen.problem, seen.problem);
      friend.name = seen.status.name || 'LOCH';
      this.data.friends.push(friend);
      this.#seen.set(friend.id, seen);
      this.save();
    } else if (op === 'remove') {
      this.data.friends = this.data.friends.filter((f) => f.id !== id);
      this.#seen.delete(id);
      this.save();
    } else check(op === undefined, 'Nieznana operacja.');
    return this.view();
  }
  async fetch(friend) {
    try {
      const gist = await this.api('GET', 'gists/' + friend.gist);
      const file = gist?.files?.[fileName];
      if (typeof file?.content !== 'string' || file.truncated || file.content.length > limit) throw Error('format');
      const status = readStatus(unseal(file.content, Buffer.from(friend.key, 'base64url'), friend.gist), this.now());
      const before = this.#seen.get(friend.id)?.status;
      return { status: before && before.at > status.at ? before : status, problem: '' };
    } catch (error) {
      return {
        status: this.#seen.get(friend.id)?.status || null,
        problem: error instanceof RangeError ? error.message : 'Nie udało się odczytać statusu znajomego.',
      };
    }
  }
  // Publish changes at most once a minute. While agents work, confirm the status every ten minutes.
  tick(force = false) {
    return (this.#busy ||= this.#tick(force).finally(() => (this.#busy = null)));
  }
  async #tick(force) {
    const now = this.now();
    if (this.data.sharing) {
      const status = this.status();
      const text = JSON.stringify(status);
      const age = now - this.#sent.at;
      if (force || (text !== this.#sent.text && age >= minute) || (status.work.length && age >= 10 * minute)) {
        const last = this.#sent;
        this.#sent = { text, at: now };
        try {
          await this.publish(status);
          this.error = '';
        } catch (error) {
          this.#sent = { text: last.text, at: now }; // Try again in a minute.
          this.error = error instanceof RangeError ? error.message : 'GitHub nie odpowiedział. Spróbuj ponownie za chwilę.';
        }
      }
    }
    if (this.data.friends.length && (force || now - this.#read >= minute)) {
      this.#read = now;
      await Promise.all(
        this.data.friends.map(async (f) => {
          const seen = await this.fetch(f);
          this.#seen.set(f.id, seen);
          if (seen.status?.name) f.name = seen.status.name;
        }),
      );
    }
  }
}
