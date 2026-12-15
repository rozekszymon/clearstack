import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { check, images, localFolder } from './projects.mjs';

const invalid = 'Nie można zapisać obrazów w tej sesji.';
const same = (a, b) => a.dev === b.dev && a.ino === b.ino;

async function room(directory, original) {
  check(localFolder(directory) === directory, invalid);
  const stat = await fs.lstat(directory, { bigint: true });
  check(stat.isDirectory() && (!original || same(stat, original)), invalid);
  return stat;
}

async function verify(directory, original, { file, identity }) {
  await room(directory, original);
  const stat = await fs.lstat(file, { bigint: true });
  check(
    stat.isFile() && stat.nlink === 1n && same(stat, identity) && (await fs.realpath(file)) === file,
    invalid,
  );
}

export async function saveNoteImages(directory, encoded) {
  const refs = images(encoded);
  check(refs.length > 0, 'Dodaj co najmniej jeden obraz.');
  const created = [];
  let original;
  try {
    original = await room(directory);
    for (const { name, bytes } of refs) {
      await room(directory, original);
      const file = path.join(directory, 'note-' + randomBytes(16).toString('hex') + path.extname(name));
      const handle = await fs.open(file, 'wx', 0o600);
      try {
        const entry = { file, identity: await handle.stat({ bigint: true }) };
        created.push(entry);
        await verify(directory, original, entry);
        await handle.writeFile(bytes);
      } finally {
        await handle.close();
      }
    }
    for (const entry of created) await verify(directory, original, entry);
    return created.map(({ file }) => file);
  } catch {
    // A name collision or a path replaced since creation must never remove another file.
    for (const entry of created) {
      try {
        await verify(directory, original, entry);
        await fs.unlink(entry.file);
      } catch {
        // The original file is no longer safely addressable.
      }
    }
    throw new RangeError(invalid);
  }
}
