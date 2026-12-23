import { execFile } from 'node:child_process';
import { lstat, readdir, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const windows = process.platform === 'win32';
const home = os.homedir();
const invalid = 'Podaj pełną ścieżkę do lokalnego folderu.';
const unavailable = 'Nie ma takiego folderu lub brakuje dostępu.';
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
let pendingLocations,
  refreshAt = 0;

async function locations() {
  const desktop = path.join(home, 'Desktop');
  if (!windows) return { roots: ['/'], desktop };
  // Only the system executable receives this fixed command. Never interpolate a path from the request.
  const system = process.env.SystemRoot;
  const exe = path.join(system, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const script = [
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
    '[Environment]::GetFolderPath("DesktopDirectory","DoNotVerify")',
    '[IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -in "Fixed","Removable","Ram" -and $_.IsReady } | ForEach-Object { $_.Name }',
  ].join(';');
  try {
    const { stdout } = await promisify(execFile)(exe, ['-NoProfile', '-NonInteractive', '-Command', script], {
      cwd: system,
      windowsHide: true,
      timeout: 3000,
      maxBuffer: 32768,
    });
    const [redirected, ...lines] = stdout.split(/\r?\n/);
    const roots = lines.filter((s) => /^[A-Za-z]:\\$/.test(s)).map((s) => s.toUpperCase());
    if (roots.length) return { roots, desktop: redirected || desktop };
  } catch {
    // On locked down Windows systems, offer only the known local system drive.
  }
  return { roots: [path.parse(system).root.toUpperCase()], desktop };
}

function getLocations() {
  if (!pendingLocations || Date.now() >= refreshAt) {
    pendingLocations = locations();
    refreshAt = Date.now() + 30000;
  }
  return pendingLocations;
}

// The user's own folder and other local drives. System folders on the main drive stay outside.
export async function computerFolders() {
  const { roots } = await getLocations();
  const own = path.parse(home).root.toUpperCase();
  return [home, ...(windows ? roots.filter((root) => root !== own) : [])];
}

function validName(name) {
  if (/[\x00-\x1f]/.test(name)) return false;
  if (!windows) return true;
  return !/[<>:"|?*]|[. ]$/.test(name) && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name);
}

async function localDirectory(input, roots) {
  if (
    typeof input !== 'string' ||
    input.length > 32767 ||
    !path.isAbsolute(input) ||
    /^[\\/]{2}/.test(input) ||
    /[\x00-\x1f]/.test(input)
  ) {
    throw new RangeError(invalid);
  }
  const normalized = path.resolve(input);
  const root = path.parse(normalized).root;
  if (windows && (!/^[a-z]:[\\/]/i.test(input) || !roots.includes(root.toUpperCase()))) {
    throw new RangeError('Wybierz folder na dysku lokalnym.');
  }
  // Check each component before traversing it. A junction on a local disk may point to a network share.
  let current = root;
  const parts = normalized.slice(root.length).split(path.sep).filter(Boolean);
  if (!parts.every(validName)) throw new RangeError(invalid);
  for (const part of parts) {
    current = path.join(current, part);
    if (!(await lstat(current)).isDirectory()) throw new RangeError(unavailable);
  }
  const canonical = await realpath(current);
  if (windows && !roots.includes(path.parse(canonical).root.toUpperCase())) throw new RangeError(unavailable);
  return canonical;
}

async function shortcuts({ roots, desktop }) {
  const result = await Promise.all(
    [
      ['Dom', home],
      ['Pulpit', desktop],
    ].map(async ([name, raw]) => {
      try {
        return { name, path: await localDirectory(raw, roots) };
      } catch {
        return null;
      }
    }),
  );
  return [...result.filter(Boolean), ...roots.map((root) => ({ name: root, path: root }))];
}

export async function browseFolders(input = '') {
  try {
    const places = await getLocations();
    const folder = await localDirectory(input === '' ? home : input, places.roots);
    const [items, links] = await Promise.all([readdir(folder, { withFileTypes: true }), shortcuts(places)]);
    const parent = path.dirname(folder);
    return {
      path: folder,
      parent: parent === folder ? null : parent,
      entries: items
        .filter((e) => e.isDirectory() && validName(e.name))
        .map((e) => e.name)
        .sort(collator.compare),
      shortcuts: links,
      selectable: folder !== parent,
      separator: path.sep,
    };
  } catch (error) {
    if (error instanceof RangeError && !error.code) throw error;
    throw new RangeError(unavailable);
  }
}
