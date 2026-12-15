import fs from 'node:fs';
import path from 'node:path';

const limit = 10 * 1024 * 1024;
const extensions = ['png', 'jpg', 'webp'];
const invalid = () => new RangeError('Brak prawidłowego podglądu agenta.');

function stem(directory, agent) {
  if (
    typeof directory !== 'string' ||
    !path.isAbsolute(directory) ||
    /[\0\r\n]/.test(directory) ||
    typeof agent !== 'string' ||
    !/^[a-z][a-z0-9_-]{0,37}$/.test(agent)
  )
    throw invalid();
  return path.join(directory, 'preview-' + agent);
}

export function previewInfo(directory, agent, lang = 'pl') {
  const file = stem(directory, agent);
  if (lang === 'en')
    return (
      'If you are working on images, effects or screenshots and already have a preview, ' +
      'copy the latest version to “' +
      file +
      '.png” (.jpg or .webp is also fine, up to 10 MB). ' +
      'Keep updating that file. Skip this step if you have no preview. Do not record your screen for the dashboard.'
    );
  return (
    'Jeśli tworzysz obrazy, efekty lub screeny i masz gotowy podgląd, skopiuj najnowszy do pliku „' +
    file +
    '.png” (możesz też użyć rozszerzenia .jpg lub .webp, maksymalnie 10 MB). ' +
    'Aktualizuj ten sam plik. Jeśli nie masz podglądu, pomiń ten krok. Nie nagrywaj ekranu na potrzeby panelu.'
  );
}

function matches(ext, header) {
  if (ext === 'png') return header.toString('hex', 0, 8) === '89504e470d0a1a0a';
  if (ext === 'jpg') return header.toString('hex', 0, 3) === 'ffd8ff';
  return header.toString('latin1', 0, 4) === 'RIFF' && header.toString('latin1', 8, 12) === 'WEBP';
}

// Probe just the three fixed names. The latest valid format wins when an agent switches format.
function latest(directory, agent, includeImage) {
  const prefix = stem(directory, agent);
  const dir = path.resolve(directory);
  try {
    if (!fs.lstatSync(dir).isDirectory() || fs.realpathSync.native(dir) !== dir) throw invalid();
    const candidates = [];
    for (const ext of extensions) {
      const file = prefix + '.' + ext;
      const st = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!st?.isFile() || st.nlink !== 1 || st.size < 12 || st.size > limit) continue;
      candidates.push({ file, ext, st });
    }
    for (const { file, ext, st } of candidates.sort((a, b) => b.st.mtimeMs - a.st.mtimeMs)) {
      if (fs.realpathSync.native(file) !== file) continue;
      const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      try {
        const now = fs.fstatSync(fd);
        if (
          !now.isFile() ||
          now.nlink !== 1 ||
          now.ino !== st.ino ||
          now.dev !== st.dev ||
          now.size !== st.size ||
          now.mtimeMs !== st.mtimeMs
        )
          continue;
        const buffer = Buffer.alloc(includeImage ? st.size : 12);
        if (fs.readSync(fd, buffer, 0, buffer.length, 0) !== buffer.length || !matches(ext, buffer)) continue;
        const version = ext + '-' + st.mtimeMs + '-' + st.size;
        return includeImage
          ? { name: path.basename(file), version, data: buffer.toString('base64') }
          : { agent, version };
      } finally {
        fs.closeSync(fd);
      }
    }
  } catch {
    throw invalid();
  }
  throw invalid();
}

export function previewList(directory, team) {
  const result = [];
  for (const agent of new Set(team)) {
    try {
      result.push(latest(directory, agent, false));
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  return result;
}

export function previewImage(directory, agent) {
  return latest(directory, agent, true);
}
