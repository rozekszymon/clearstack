import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { legacyRooms, legacyTopics } from './channel.mjs';
import { supportsAccess } from './providers.mjs';

export const uid = () => randomBytes(4).toString('hex');
export function check(value, message = 'Niepoprawne dane.') {
  if (!value) throw new RangeError(message);
}
export function localFolder(raw) {
  check(
    typeof raw === 'string' && path.isAbsolute(raw) && !/[\0-\x1f]/.test(raw) && !/^[\\/]{2}/.test(raw),
    'Podaj pełną ścieżkę do lokalnego folderu.',
  );
  if (process.platform === 'win32') check(/^[A-Za-z]:[\\/]/.test(raw), 'Wybierz folder na dysku lokalnym.');
  let folder;
  try {
    folder = fs.realpathSync.native(raw);
    check(fs.statSync(folder).isDirectory());
  } catch {
    throw new RangeError('Nie ma takiego folderu lub brakuje dostępu.');
  }
  check(
    folder !== path.parse(folder).root && !/^[\\/]{2}/.test(folder),
    'Wybierz konkretny folder projektu.',
  );
  return folder;
}
const file = (p) => fs.lstatSync(p, { throwIfNoEntry: false })?.isFile();
export const isVFX = (cwd) =>
  file(path.join(cwd, 'tools/vfx_talk.py')) && file(path.join(cwd, 'docs/game/loch/studio.md'));

export function images(input) {
  check(Array.isArray(input) && input.length <= 8, 'Możesz dodać do 8 obrazów.');
  let total = 0;
  return input.map((encoded, i) => {
    check(
      typeof encoded === 'string' && encoded.length <= 14 * 1024 * 1024 && !/[^a-zA-Z0-9+/=]/.test(encoded),
      'Uszkodzony obraz.',
    );
    const bytes = Buffer.from(encoded, 'base64');
    total += bytes.length;
    check(
      bytes.length <= 10 * 1024 * 1024 && total <= 32 * 1024 * 1024,
      'Limit to 10 MB na obraz i 32 MB łącznie.',
    );
    const type =
      bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
        ? 'png'
        : bytes.subarray(0, 3).toString('hex') === 'ffd8ff'
          ? 'jpg'
          : bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP'
            ? 'webp'
            : '';
    check(type && bytes.length > 24, 'Dozwolone są pliki PNG, JPG i WebP.');
    return { name: 'screen-' + String(i + 1).padStart(2, '0') + '.' + type, bytes };
  });
}
export function fromAgent(providers, id) {
  if (typeof id !== 'string' || !/^(?:codex|claude|gemini|copilot)[2-8]?$/.test(id)) return;
  return providers.find((p) => p.id === id.replace(/[2-8]$/, ''));
}
export function settings(input, providers, accounts = []) {
  check(
    Array.isArray(input) &&
      input.length <= providers.length + 7 &&
      input.filter((a) => a?.enabled).length <= 8,
    'Sprawdź zespół.',
  );
  const ids = new Set();
  return input.map((s) => {
    const provider = fromAgent(providers, s?.id);
    check(provider && !ids.has(s.id), 'Nieznany lub powtórzony agent.');
    ids.add(s.id);
    for (const key of ['role', 'mode', 'model', 'effort'])
      check(typeof s[key] === 'string' && s[key].length <= 128 && !/[\0-\x1f]/.test(s[key]));
    check(typeof s.enabled === 'boolean' && typeof s.verbose === 'boolean');
    const extras = {};
    if (s.instructions !== undefined) {
      check(
        typeof s.instructions === 'string' &&
          s.instructions.length <= 1800 &&
          !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s.instructions),
        'Sprawdź instrukcje agenta.',
      );
      if (s.instructions.trim()) extras.instructions = s.instructions.trim();
    }
    for (const [k, allowed] of [
      ['verbosity', provider.verbosityLevels],
      ['webSearch', provider.webSearchModes],
    ]) {
      if (s[k] === undefined || s[k] === '') continue;
      check(typeof s[k] === 'string' && allowed?.includes(s[k]), 'Sprawdź ustawienia modelu.');
      extras[k] = s[k];
    }
    if (s.deniedTools !== undefined) {
      check(
        Array.isArray(s.deniedTools) &&
          s.deniedTools.length <= (provider.restrictTools?.length || 0) &&
          s.deniedTools.every((tool) => typeof tool === 'string' && provider.restrictTools?.includes(tool)),
        'Sprawdź ustawienia modelu.',
      );
      if (s.deniedTools.length) extras.deniedTools = [...new Set(s.deniedTools)];
    }
    if (s.account) {
      check(
        accounts.some((a) => a.id === s.account && a.provider === provider.id),
        'To konto usunięto. Wybierz inne w ustawieniach agenta.',
      );
      extras.account = s.account;
    }
    if (s.access) {
      check(s.access === 'computer' && supportsAccess(provider), 'Ten agent nie obsługuje dostępu do całego komputera.');
      extras.access = s.access;
    }
    return {
      id: s.id,
      enabled: s.enabled,
      role: s.role.trim(),
      model: s.model.trim(),
      effort: s.effort,
      mode: s.mode,
      verbose: s.verbose,
      ...extras,
    };
  });
}

function branch(root) {
  try {
    const head = path.join(root, '.git', 'HEAD');
    if (file(head) && fs.statSync(head).size < 1024)
      return fs
        .readFileSync(head, 'utf8')
        .trim()
        .replace(/^ref: refs\/heads\//, '')
        .slice(0, 80);
  } catch {}
  return '';
}

export class Projects {
  constructor(home, initial = []) {
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
    this.home = fs.realpathSync.native(home);
    this.index = path.join(this.home, 'projects.json');
    this.data = fs.existsSync(this.index)
      ? JSON.parse(fs.readFileSync(this.index, 'utf8'))
      : { projects: [], rooms: [] };
    for (const p of initial) {
      if (fs.existsSync(p.path) && !this.data.projects.some((q) => q.path === p.path)) this.add(p);
    }
    for (const p of this.data.projects) if (isVFX(p.path)) this.legacy(p);
  }
  save() {
    const tmp = this.index + '.' + uid() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, this.index);
  }
  add({ path: folder, name }) {
    folder = localFolder(folder);
    const existing = this.data.projects.find((p) => p.path === folder);
    if (existing) return existing;
    check(this.data.projects.length < 100, 'Osiągnięto limit 100 lokalnych projektów.');
    name = String(name || '').trim() || path.basename(folder);
    check(name.length <= 80 && !/[\0-\x1f]/.test(name), 'Podaj nazwę projektu do 80 znaków.');
    const p = { id: uid(), path: folder, name, settings: [], strategy: 'team' };
    this.data.projects.push(p);
    this.save();
    if (isVFX(folder)) this.legacy(p);
    return p;
  }
  get(id) {
    const p = this.data.projects.find((p) => p.id === id);
    check(p, 'Nie znaleziono projektu.');
    return p;
  }
  public() {
    return this.data.projects.map((p) => ({
      ...p,
      branch: branch(p.path),
      vfx: isVFX(p.path),
      exists: fs.existsSync(p.path),
    }));
  }
  directory(r) {
    return r.external
      ? path.join(this.get(r.project).path, 'kresy_work/loch/duo', r.id)
      : path.join(this.home, 'rooms', r.id);
  }
  legacy(p) {
    // The old launcher made a directory only when someone attached a screenshot.
    // Some rooms exist exclusively in the SQLite channel, others only on disk.
    const local = this.recovered(p);
    const parent = path.join(p.path, 'kresy_work/loch/duo');
    const duos = new Map(legacyRooms(p.path).map((row) => [row.id, row]));
    if (fs.existsSync(parent) && fs.realpathSync.native(parent) === parent) {
      for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
        if (!entry.isDirectory() || !/^[a-f0-9]{8}$/.test(entry.name)) continue;
        const dir = path.join(parent, entry.name);
        const row = duos.get(entry.name) || { id: entry.name };
        row.pictures = fs
          .readdirSync(dir)
          .filter((n) => /^screen-\d\d\.(png|jpg|webp)$/.test(n))
          .sort()
          .slice(0, 8);
        row.created = fs.statSync(dir).birthtimeMs || row.created;
        duos.set(row.id, row);
      }
    }
    for (const row of [...duos.values(), ...legacyTopics(p.path)]) {
      const thread = typeof row.topic === 'string';
      const key = thread ? row.topic : 'duo.' + row.id;
      const id = thread
        ? createHash('sha256')
            .update(p.id + '\0' + key)
            .digest('hex')
            .slice(0, 8)
        : row.id;
      const prior = this.data.rooms.find((r) => r.id === id);
      if (prior && (!prior.external || prior.project !== p.id || prior.topic !== row.topic)) continue;
      const extra = Object.hasOwn(local, key) ? local[key] : null;
      const field = (k, n) => (typeof extra?.[k] === 'string' ? extra[k].trim().slice(0, n) : '');
      const agents = thread
        ? row.agents.filter((a) => a !== 'hub' && /^[a-z][a-z0-9_-]{0,37}$/.test(a)).slice(0, 8)
        : ['codex', 'claude'];
      const title =
        field('title', 120) ||
        (thread ? key.replace(/^effect\.(lore_)?/, '').replace(/[._]/g, ' ') || 'LOCH' : '');
      const record = {
        id,
        external: true,
        project: p.id,
        task: field('task', 5000),
        note: field('note', 5000),
        title,
        topic: row.topic,
        created: row.created || null,
        updated: row.updated || null,
        pictures: row.pictures || [],
        team: (agents.length ? agents : ['agent']).map((id) => ({ id })),
      };
      if (prior) Object.assign(prior, record);
      else this.data.rooms.push(record);
    }
  }
  recovered(p) {
    // Explicit, local metadata only. Never scan provider logs or project files for prompts.
    try {
      const src = path.join(this.home, 'imports', p.id + '.json');
      if (file(src) && fs.realpathSync.native(src) === src && fs.statSync(src).size <= 1024 * 1024) {
        const data = JSON.parse(fs.readFileSync(src, 'utf8'));
        if (data && typeof data === 'object' && !Array.isArray(data)) return data;
      }
    } catch {}
    return {};
  }
  continuation(input, project) {
    if (input == null) return;
    const prior = this.room(input.room);
    check(prior.project === project, 'Wybierz sesję z tego projektu.');
    check(
      typeof input.text === 'string' &&
        input.text.trim() &&
        input.text.length <= 24000 &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(input.text),
      'Sprawdź kontekst sesji.',
    );
    return { room: prior.id, text: input.text.trim() };
  }
  context(room) {
    if (!room.parent) return '';
    const src = path.join(this.directory(room), 'context.txt');
    try {
      if (file(src) && fs.realpathSync.native(src) === src && fs.statSync(src).size <= 96000)
        return fs.readFileSync(src, 'utf8').slice(0, 24000);
    } catch {}
    return '';
  }
  room(id) {
    const r = this.data.rooms.find((r) => r.id === id);
    check(r, 'Nie znaleziono sesji.');
    return r;
  }
  picture(r, index) {
    const name = Number.isInteger(index) ? r.pictures[index] : null;
    check(name && /^screen-\d\d\.(png|jpg|webp)$/.test(name), 'Brak obrazu.');
    const src = path.join(this.directory(r), name);
    check(
      file(src) &&
        fs.realpathSync.native(src) === src &&
        fs.statSync(src).nlink === 1 &&
        fs.statSync(src).size <= 10 * 1024 * 1024,
    );
    return fs.readFileSync(src).toString('base64');
  }
  create(room, refs, previous) {
    const dir = this.directory(room);
    fs.mkdirSync(path.dirname(dir), { recursive: true, mode: 0o700 });
    fs.mkdirSync(dir, { mode: 0o700 });
    if (previous) fs.writeFileSync(path.join(dir, 'context.txt'), previous.text, { mode: 0o600, flag: 'wx' });
    for (const ref of refs)
      fs.writeFileSync(path.join(dir, ref.name), ref.bytes, { mode: 0o600, flag: 'wx' });
    this.data.rooms.unshift(room);
    this.save();
  }
}
