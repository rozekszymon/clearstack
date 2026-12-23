// CLI adapters only. Authentication, consent and billing stay with each CLI.
import { execFile } from 'node:child_process';
import { lstat, stat, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const windows = process.platform === 'win32';
const standard = { id: '', label: 'Standardowy' };
const plan = { id: 'plan', label: 'Planowanie' };
const levels = ['low', 'medium', 'high', 'xhigh', 'max'];
const codexLevels = ['none', 'minimal', ...levels, 'ultra', 'persistent'];
const verbosityLevels = ['low', 'medium', 'high'];
const webSearchModes = ['disabled', 'cached', 'live'];
const restrictTools = ['Bash', 'Edit', 'Write', 'WebFetch', 'WebSearch', 'Agent'];
const modelPattern = /^[a-zA-Z0-9][a-zA-Z0-9_./:+()[\] -]{0,127}$/;
const packages = {
  codex: '@openai/codex',
  claude: '@anthropic-ai/claude-code',
  gemini: '@google/gemini-cli',
  copilot: '@github/copilot',
};

async function file(name) {
  try {
    return (await stat(name)).isFile();
  } catch {
    return false;
  }
}

async function npmBin(dir, name) {
  const root = path.join(dir, 'node_modules', packages[name]);
  try {
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.[name];
    if (pkg.name !== packages[name] || !bin) return;
    const script = path.resolve(root, bin);
    if (!script.startsWith(root + path.sep) || !/\.[cm]?js$/i.test(script) || !(await file(script))) return;
    return { command: process.execPath, args: [script] };
  } catch {
    /* Optional global npm package. */
  }
}

async function locate(name) {
  const home = homedir();
  const dirs = [...(process.env.PATH || '').split(path.delimiter), path.join(home, '.local', 'bin')];
  if (name === 'agy' || name === 'gemini') {
    const custom = process.env.LOCH_GEMINI_DIR;
    if (custom && path.isAbsolute(custom)) dirs.unshift(custom, path.join(custom, 'bin'));
    if (windows) dirs.push(path.join(home, 'AppData', 'Local', 'agy', 'bin'));
  }
  if (windows) dirs.push(path.join(home, 'AppData', 'Roaming', 'npm'));
  // Never look in a user's imported project, run .cmd/.ps1, invoke npx or
  // run editor installation shims to probe for a missing agent.
  const search = [
    ...new Set(
      dirs
        .map((s) => s.replace(/^"|"$/g, ''))
        .filter(
          (dir) => path.isAbsolute(dir) && !/^\\\\/.test(dir) && !/[/\\]copilot-shim[/\\]?$/i.test(dir),
        ),
    ),
  ];
  const candidates = await Promise.all(
    search.map(async (dir) => {
      const command = path.join(dir, name + (windows ? '.exe' : ''));
      if (await file(command)) return { command, args: [] };
      if (
        packages[name] &&
        (dir === process.env.LOCH_GEMINI_DIR ||
          (windows && (await file(path.join(dir, name + '.cmd')))) ||
          path.basename(dir) === 'npm')
      ) {
        const js = await npmBin(dir, name);
        if (js) return js;
      }
    }),
  );
  return candidates.filter(Boolean);
}

const probeOptions = {
  cwd: homedir(),
  timeout: 5000,
  maxBuffer: 65536,
  windowsHide: true,
  shell: false,
};

// Desktop updates can invalidate a versioned WindowsApps path. Prefer the
// standalone npm CLI, but verify it works before hiding a second installation.
export async function probeCandidates(cli, candidates, run = execute) {
  const priority = (exe) => (cli === 'codex' && /[/\\]WindowsApps[/\\]/i.test(exe.command) ? 1 : 0);
  for (const exe of [...candidates].sort((a, b) => priority(a) - priority(b))) {
    try {
      const { stdout } = await run(exe.command, [...exe.args, '--version'], probeOptions);
      const version = stdout.match(/\b[vV]?(\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?)/)?.[1];
      if (version) return { cli, ...exe, version };
    } catch {
      /* Continue without exposing stderr or starting an interactive model. */
    }
  }
}

async function probe(cli) {
  return probeCandidates(cli, await locate(cli));
}

export async function codexModes(found, run = execute) {
  const modes = [standard, { id: 'read-only', label: 'Tylko odczyt' }];
  if (!found) return modes;
  try {
    const { stdout, stderr } = await run(found.command, [...found.args, '--help'], probeOptions);
    // Require a listed option, not a mention in prose or a similarly named flag.
    const help = [stdout, stderr].filter(Boolean).join('\n');
    if (/^[ \t]*(?:-\w,[ \t]+)?--approve-for-me(?=[ \t]|$)/m.test(help)) {
      modes.push({ id: 'review', label: 'Automatyczna weryfikacja' });
    }
  } catch {
    // A missing help response must never enable automated review.
  }
  return modes;
}

async function googleOptions(found) {
  if (found?.cli === 'gemini')
    return {
      cli: 'gemini',
      modes: [standard, plan],
      models: ['auto', 'pro', 'flash', 'flash-lite'],
    };
  // Examples published at https://codelabs.developers.google.com/antigravity-cli-hands-on
  // "agy models" requires sign-in and contacts Google. Never run it on startup.
  const options = {
    cli: 'agy',
    modes: [standard],
    efforts: [],
    models: [
      'gemini-3.8-flash-high',
      'gemini-3.8-flash-medium',
      'gemini-3.8-flash-low',
      'gemini-3.1-pro-high',
    ],
  };
  if (!found) return options;
  try {
    // AGY writes help to stderr. Older releases do not support either flag.
    const { stdout, stderr } = await execute(found.command, [...found.args, '--help'], probeOptions);
    const help = stdout + '\n' + stderr;
    if (/^\s*--mode\b.*\bplan\b/m.test(help)) options.modes.push(plan);
    const effort = help.match(/^\s*--effort\b.*/m)?.[0];
    if (effort)
      options.efforts = ['none', ...levels].filter((level) => new RegExp('\\b' + level + '\\b').test(effort));
  } catch {
    /* Use the basic AGY interface if help is unavailable. */
  }
  return options;
}

async function localText(root, name, size) {
  if (!path.isAbsolute(root) || /^[\\/]{2}/.test(root)) return '';
  const src = path.join(root, name);
  const meta = await lstat(src);
  return meta.isFile() && meta.size <= size ? readFile(src, 'utf8') : '';
}

const plain = (s, max) =>
  typeof s === 'string' && !/[\x00-\x1f\x7f<>]/.test(s) ? s.trim().slice(0, max) : '';
const tokens = (n) => (Number.isSafeInteger(n) && n > 0 ? n : undefined);

// Use only visible entries in the local CLI catalogue. Never expose the cache
// itself, project config, user credentials or raw subprocess output.
export async function codexCatalog(root = process.env.CODEX_HOME || path.join(homedir(), '.codex')) {
  const effortByModel = Object.create(null);
  const modelInfo = Object.create(null);
  let defaultModel = '',
    defaultEffort = '';
  try {
    const data = JSON.parse(await localText(root, 'models_cache.json', 32 * 1024 * 1024));
    for (const model of data.models) {
      if (model?.visibility !== 'list' || typeof model.slug !== 'string' || !modelPattern.test(model.slug))
        continue;
      const supported = Array.isArray(model.supported_reasoning_levels)
        ? model.supported_reasoning_levels
        : [];
      const efforts = codexLevels.filter((e) => supported.some((item) => item?.effort === e));
      effortByModel[model.slug] = efforts;
      modelInfo[model.slug] = {
        source: 'cache',
        name: plain(model.display_name, 128) || model.slug,
        description: plain(model.description, 250),
        context: tokens(model.context_window),
        maxContext: tokens(model.max_context_window),
        inputs: ['text', 'image', 'audio'].filter(
          (kind) => Array.isArray(model.input_modalities) && model.input_modalities.includes(kind),
        ),
        defaultEffort: efforts.includes(model.default_reasoning_level) ? model.default_reasoning_level : '',
        defaultVerbosity: verbosityLevels.includes(model.default_verbosity) ? model.default_verbosity : '',
        supportsVerbosity: typeof model.support_verbosity === 'boolean' ? model.support_verbosity : undefined,
      };
    }
  } catch {
    /* New sessions may not have a model catalogue yet. */
  }
  // Only surface exact catalogue matches from simple top-level TOML entries.
  // A table or a multiline value ends the scan; ignore project and profile overrides.
  if (Object.keys(modelInfo).length) {
    try {
      const config = await localText(root, 'config.toml', 2 * 1024 * 1024);
      for (const line of config.split(/\r?\n/)) {
        if (/^\s*#/.test(line)) continue;
        if (/^\s*\[|'''|"""/.test(line)) break;
        const row = line.match(
          /^\s*(model|model_reasoning_effort)\s*=\s*(["'])([a-zA-Z0-9._:-]{1,128})\2\s*(?:#.*)?$/,
        );
        if (row?.[1] === 'model' && Object.hasOwn(modelInfo, row[3])) defaultModel = row[3];
        if (row?.[1] === 'model_reasoning_effort' && codexLevels.includes(row[3])) defaultEffort = row[3];
      }
    } catch {
      /* No user config is also a valid CLI setup. */
    }
  }
  if (!effortByModel[defaultModel]?.includes(defaultEffort)) defaultEffort = '';
  return { models: Object.keys(modelInfo), effortByModel, modelInfo, defaultModel, defaultEffort };
}

// Documented Anthropic API defaults, not a claim about a subscription, gateway or account.
// https://code.claude.com/docs/en/model-config
// https://platform.claude.com/docs/en/about-claude/models/overview
export async function claudeCatalog(
  found,
  root = process.env.CLAUDE_CONFIG_DIR || path.join(homedir(), '.claude'),
) {
  let efforts = levels;
  let tools = restrictTools;
  if (found) {
    try {
      const { stdout, stderr } = await execute(found.command, [...found.args, '--help'], probeOptions);
      const help = stdout + '\n' + stderr;
      if (!/--disallowedTools\b/.test(help)) tools = [];
      const block = help.match(/^\s*--effort\b[^\n]*(?:\n\s*\([^)]*\))?/m)?.[0];
      if (!block) efforts = [];
      else if (/\blow\b/.test(block))
        efforts = levels.filter((level) => new RegExp('\\b' + level + '\\b').test(block));
    } catch {
      /* Preserve basic CLI options, never promise tool restrictions on an unknown version. */
      tools = [];
    }
  }
  const effortByModel = Object.create(null),
    modelInfo = Object.create(null);
  const aliases = { fable: '5.2', opus: '5.5', sonnet: '5.5', haiku: '5.5' };
  const models = Object.keys(aliases);
  for (const [alias, version] of Object.entries(aliases)) {
    const name = 'Claude ' + alias[0].toUpperCase() + alias.slice(1);
    const id = 'claude-' + alias + '-' + version.replace('.', '-');
    const info = {
      source: 'docs',
      context: 1000000,
      maxOutput: 128000,
      inputs: ['text', 'image'],
      defaultEffort: 'medium',
    };
    modelInfo[alias] = { ...info, name, aliasFor: id };
    modelInfo[id] = { ...info, name: name + ' ' + version };
    models.push(id);
    effortByModel[alias] = effortByModel[id] = efforts;
  }
  for (const alias of ['opus', 'sonnet']) {
    effortByModel['claude-' + alias + '-4-6'] = efforts.filter((level) => level !== 'xhigh');
    effortByModel['claude-' + alias + '-4-5'] = [];
  }
  effortByModel['claude-haiku-4-5'] = [];
  let defaultModel = '',
    defaultEffort = '';
  try {
    const config = JSON.parse(await localText(root, 'settings.json', 2 * 1024 * 1024));
    if (models.includes(config?.model)) defaultModel = config.model;
    if (efforts.includes(config?.effortLevel)) defaultEffort = config.effortLevel;
  } catch {
    /* Defaults can also be chosen at runtime by Claude. */
  }
  return { models, modelInfo, effortByModel, efforts, defaultModel, defaultEffort, restrictTools: tools };
}

export async function discover() {
  const [codex, claude, google, copilot, catalog] = await Promise.all([
    probe('codex'),
    probe('claude'),
    probe('agy').then((found) => found || probe('gemini')),
    probe('copilot'),
    codexCatalog(),
  ]);
  const [anthropic, gemini, modes] = await Promise.all([
    claudeCatalog(claude),
    googleOptions(google),
    codexModes(codex),
  ]);
  function provider(id, name, found, installUrl, settings) {
    return {
      id,
      name,
      available: Boolean(found),
      version: '',
      command: '',
      args: [],
      cli: id,
      installUrl,
      efforts: [],
      defaultModel: '',
      defaultEffort: '',
      modelInfo: {},
      verbosityLevels: [],
      webSearchModes: [],
      restrictTools: [],
      verbose: false,
      ...found,
      ...settings,
    };
  }
  return [
    provider('codex', 'Codex', codex, 'https://developers.openai.com/codex/cli/', {
      ...catalog,
      efforts: levels,
      verbosityLevels,
      webSearchModes,
      modes,
      verbose: true,
    }),
    provider('claude', 'Claude Code', claude, 'https://code.claude.com/docs/en/setup', {
      ...anthropic,
      modes: [standard, plan],
      verbose: true,
    }),
    provider('gemini', 'Gemini', google, 'https://antigravity.google/docs/cli/getting-started', gemini),
    provider(
      'copilot',
      'GitHub Copilot',
      copilot,
      'https://docs.github.com/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli',
      {
        models: ['auto', 'gpt-5.3-codex', 'claude-haiku-4.5'],
        efforts: levels,
        modes: [standard, plan],
      },
    ),
  ];
}

// provider MUST come from discover() on the server. Only settings, task text
// and the server's own attachment paths may vary from one request to the next.
// Let an agent hand over its stage report without a permission prompt. This covers one LOCH folder
// and file edits only. Every other action keeps the CLI's own permission rules.
function reportAccess(provider, folder) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || /[\r\n\0,()*]/.test(folder)) return [];
  if (provider.id === 'codex') return ['--add-dir', folder];
  if (provider.id !== 'claude') return [];
  const posix = folder.replace(/^([A-Za-z]):/, (_, drive) => '/' + drive.toLowerCase()).replaceAll('\\', '/');
  return ['--add-dir', folder, '--allowedTools', 'Edit(/' + posix + '/**)'];
}

// Whole-computer access widens the folders an agent may use. The sandbox and every permission prompt
// of the CLI stay on. AGY is left out: its folder option is not documented.
const folderFlags = { codex: '--add-dir', claude: '--add-dir', copilot: '--add-dir', gemini: '--include-directories' };
export const supportsAccess = (provider) => !!provider && Object.hasOwn(folderFlags, provider.id) && provider.cli !== 'agy';

// "auto" starts at the highest level the model supports. A step marked as light uses a smaller
// model or a lower level. ultra and persistent stay a deliberate choice.
const strongest = ['max', 'xhigh', 'high', 'medium'];
const lightest = ['low', 'minimal', 'medium'];
const lightModels = { claude: 'haiku', gemini: 'flash' };
export const supportsAuto = (provider) => !!provider?.efforts?.length || Object.hasOwn(lightModels, provider?.id);
export function resolvePower(provider, settings) {
  const { light = false, ...rest } = settings || {};
  if (rest.effort !== 'auto') return rest;
  const smaller = light && lightModels[provider.id];
  if (smaller && provider.models?.includes(smaller)) rest.model = smaller;
  const selected = rest.model || provider.defaultModel;
  const known = Object.hasOwn(provider.effortByModel || {}, selected)
    ? provider.effortByModel[selected]
    : provider.efforts || [];
  return { ...rest, effort: (light ? lightest : strongest).find((level) => known.includes(level)) || '' };
}

export function buildCommand(provider, settings, prompt, images = [], reports = '', folders = []) {
  if (!provider?.available || !provider.command) throw new Error('Najpierw zainstaluj wybranego agenta.');
  const {
    model = '',
    effort = '',
    mode = '',
    verbose = false,
    verbosity = '',
    webSearch = '',
    deniedTools = [],
    access = '',
  } = resolvePower(provider, settings);
  const selected = model || provider.defaultModel;
  const knownLevels = Object.hasOwn(provider.effortByModel || {}, selected)
    ? provider.effortByModel[selected]
    : provider.efforts;
  if (typeof model !== 'string' || (model && !modelPattern.test(model)))
    throw new Error('Niepoprawna nazwa modelu.');
  if (effort !== '' && !knownLevels.includes(effort))
    throw new Error('Model nie obsługuje tego poziomu wysiłku.');
  if (!provider.modes.some((item) => item.id === mode)) throw new Error('Nieobsługiwany tryb pracy.');
  if (typeof verbose !== 'boolean' || (verbose && !provider.verbose))
    throw new Error('Nieobsługiwany tryb szczegółowy.');
  if (
    verbosity !== '' &&
    (provider.id !== 'codex' ||
      !verbosityLevels.includes(verbosity) ||
      provider.modelInfo?.[selected]?.supportsVerbosity === false)
  )
    throw new Error('Nieobsługiwany poziom szczegółowości.');
  if (webSearch !== '' && (provider.id !== 'codex' || !webSearchModes.includes(webSearch)))
    throw new Error('Nieobsługiwany tryb wyszukiwania.');
  if (
    !Array.isArray(deniedTools) ||
    deniedTools.length > restrictTools.length ||
    !deniedTools.every(
      (tool) =>
        provider.id === 'claude' && restrictTools.includes(tool) && provider.restrictTools?.includes(tool),
    )
  )
    throw new Error('Nieobsługiwane ograniczenie narzędzi.');
  if (!Array.isArray(folders) || folders.some((p) => typeof p !== 'string' || !path.isAbsolute(p) || /[\r\n\0]/.test(p)))
    throw new Error('Niepoprawna ścieżka folderu.');
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.includes('\0'))
    throw new Error('Niepoprawna treść zadania.');
  if (
    !Array.isArray(images) ||
    images.some((p) => typeof p !== 'string' || !path.isAbsolute(p) || /[\r\n\0]/.test(p))
  ) {
    throw new Error('Niepoprawna ścieżka obrazu.');
  }
  const args = [...provider.args];
  if (model) args.push('--model', model);
  if (reports) args.push(...reportAccess(provider, reports));
  if (access === 'computer' && mode !== 'read-only') {
    if (!supportsAccess(provider)) throw new Error('Ten agent nie obsługuje dostępu do całego komputera.');
    for (const folder of folders) args.push(folderFlags[provider.id], folder);
  }
  switch (provider.id) {
    case 'codex':
      if (mode === 'read-only') args.push('--sandbox', 'read-only');
      if (mode === 'review') args.push('--approve-for-me');
      if (effort) args.push('-c', 'model_reasoning_effort=' + effort);
      if (verbosity || verbose) args.push('-c', 'model_verbosity=' + (verbosity || 'high'));
      if (webSearch) args.push('-c', 'web_search=' + webSearch);
      for (const image of images) args.push('--image=' + image);
      args.push('--', prompt);
      break;
    case 'claude':
      if (mode === 'plan') args.push('--permission-mode', 'plan');
      if (effort) args.push('--effort', effort);
      if (verbose) args.push('--verbose');
      if (deniedTools.length) args.push('--disallowedTools', [...new Set(deniedTools)].join(','));
      args.push('--', prompt);
      break;
    case 'gemini':
      if (provider.cli === 'gemini') args.push('--approval-mode', mode || 'default');
      else {
        if (mode === 'plan') args.push('--mode', 'plan');
        if (effort) args.push('--effort', effort);
      }
      args.push('--prompt-interactive', prompt);
      break;
    case 'copilot':
      if (mode === 'plan') args.push('--mode', 'plan');
      if (effort) args.push('--effort', effort);
      args.push('--interactive', prompt);
      break;
    default:
      throw new Error('Nieznany agent.');
  }
  return { command: provider.command, args };
}
