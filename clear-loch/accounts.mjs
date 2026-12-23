// Separate sign-ins for one CLI. Each account is a folder that the CLI itself fills and reads.
// LOCH passes the folder to the CLI and never opens the credentials inside it.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { check, uid } from './projects.mjs';

// https://code.claude.com/docs/en/authentication (Log in with multiple accounts)
// https://learn.chatgpt.com/docs/config-file/environment-variables (CODEX_HOME)
const adapters = {
  codex: {
    variable: 'CODEX_HOME',
    // A key in the environment would win over the chosen account.
    drop: ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN'],
    login: ['login'],
    logout: ['logout'],
    status: ['login', 'status'],
  },
  claude: {
    variable: 'CLAUDE_CONFIG_DIR',
    drop: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_PROFILE'],
    login: ['auth', 'login'],
    logout: ['auth', 'logout'],
    status: ['auth', 'status'],
  },
};
export const supportsAccounts = (provider) => Object.hasOwn(adapters, provider);

export class Accounts {
  constructor(home) {
    this.root = path.join(home, 'accounts');
    this.index = path.join(this.root, 'accounts.json');
    this.list = fs.existsSync(this.index) ? JSON.parse(fs.readFileSync(this.index, 'utf8')) : [];
  }
  save() {
    const tmp = this.index + '.' + uid() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.list, null, 2), { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, this.index);
  }
  public() {
    return this.list.map(({ id, provider, name }) => ({ id, provider, name }));
  }
  get(id) {
    const account = this.list.find((a) => a.id === id);
    check(account, 'To konto usunięto. Wybierz inne w ustawieniach agenta.');
    return account;
  }
  add(provider, name) {
    check(typeof provider === 'string' && supportsAccounts(provider), 'Ten agent nie obsługuje osobnych kont.');
    name = typeof name === 'string' ? name.trim() : '';
    check(name && name.length <= 40 && !/[\0-\x1f]/.test(name), 'Podaj nazwę konta do 40 znaków.');
    check(this.list.length < 20, 'Możesz dodać do 20 kont.');
    check(!this.list.some((a) => a.provider === provider && a.name === name), 'Takie konto już istnieje.');
    const account = { id: uid(), provider, name };
    fs.mkdirSync(this.folder(account), { recursive: true, mode: 0o700 });
    this.list.push(account);
    this.save();
    return account;
  }
  remove(id) {
    const account = this.get(id);
    // Unregister first. A locked file must not leave a half removed account in the list.
    this.list = this.list.filter((a) => a !== account);
    this.save();
    fs.rmSync(this.folder(account), { recursive: true, force: true, maxRetries: 3 });
  }
  folder({ provider, id }) {
    return path.join(this.root, provider + '-' + id);
  }
  // undefined removes a variable that LOCH inherited.
  env(id) {
    if (!id) return {};
    const account = this.get(id);
    const { variable, drop } = adapters[account.provider];
    return { ...Object.fromEntries(drop.map((name) => [name, undefined])), [variable]: this.folder(account) };
  }
  command(id, kind, provider) {
    check(provider?.available && provider.command, 'Najpierw zainstaluj wybranego agenta.');
    return { command: provider.command, args: [...provider.args, ...adapters[this.get(id).provider][kind]] };
  }
  // Only the exit code is used. The output can contain an e-mail address or an organization.
  run(id, kind, provider) {
    const { command, args } = this.command(id, kind, provider);
    const env = { ...process.env, ...this.env(id) };
    return new Promise((resolve) => {
      execFile(command, args, { env, windowsHide: true, timeout: 15000, cwd: this.root }, (error) =>
        resolve(error ? (typeof error.code === 'number' ? 'out' : 'unknown') : 'in'),
      );
    });
  }
}
