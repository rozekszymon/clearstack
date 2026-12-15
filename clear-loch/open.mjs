// Optional Windows shortcut. No GUI is required when running npm start in a terminal.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
const url = 'http://127.0.0.1:4801/';
async function isRunning() {
  try {
    const health = await (
      await fetch(url + 'health', { signal: AbortSignal.timeout(600), redirect: 'error' })
    ).json();
    return health.app === 'clear-loch' && health.testing === false;
  } catch {
    return false;
  }
}
if (!(await isRunning())) {
  if (!fs.existsSync(path.join(import.meta.dirname, 'node_modules/node-pty')))
    throw Error('Run npm ci in clear-loch first.');
  const server = spawn(
    process.execPath,
    [path.join(import.meta.dirname, 'server.mjs'), ...process.argv.slice(2)],
    {
      detached: true,
      cwd: import.meta.dirname,
      windowsHide: true,
      stdio: 'ignore',
    },
  );
  server.unref();
  for (let i = 0; i < 80; i++) {
    if ((await isRunning()) || server.exitCode !== null) break;
    await wait(200);
  }
  if (!(await isRunning()))
    throw Error('ClearLOCH failed to start. Try npm start in clear-loch and check port 4801.');
}
if (process.platform === 'win32') {
  const exe = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  execFileSync(
    exe,
    ['-NoProfile', '-NonInteractive', '-Command', "Start-Process -FilePath 'http://127.0.0.1:4801/'"],
    { windowsHide: true },
  );
} else console.log(url);
