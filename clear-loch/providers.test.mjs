import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { discover, buildCommand, probeCandidates, codexCatalog, codexModes, claudeCatalog } from './providers.mjs';

// Discovery only checks --version and --help. No test starts a model or requires a login.
const found = await discover();
const [codex, claude, google, copilot] = found.map((p) => ({
  ...p,
  available: true,
  command: '/fixed/' + p.id,
  args: [],
}));
const prompt = 'Porównaj pliki "tekst" & "grafika".\n$env:PATH | %USERPROFILE%';
const images = ['obraz 1.png', 'ujęcie & detale.jpg'].map((file) => resolve(file));

test('only recognized Claude settings are shown as suggested defaults', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'loch-claude-'));
  const config = join(root, 'settings.json');
  t.after(async () => {
    await rm(config, { force: true });
    await rmdir(root);
  });
  await writeFile(config, JSON.stringify({ model: 'opus', effortLevel: 'high', env: { token: 'private' } }));
  const info = await claudeCatalog(null, root);
  assert.equal(info.defaultModel, 'opus');
  assert.equal(info.defaultEffort, 'high');
  assert.doesNotMatch(JSON.stringify(info), /private/);
  await writeFile(config, JSON.stringify({ model: 'unknown-private', effortLevel: 'private' }));
  assert.doesNotMatch(JSON.stringify(await claudeCatalog(null, root)), /private/);
});

test('four CLI adapters without keys or installation commands', () => {
  assert.deepEqual(
    found.map((p) => p.id),
    ['codex', 'claude', 'gemini', 'copilot'],
  );
  for (const p of found) {
    assert.ok(p.installUrl.startsWith('https://'));
    assert.equal(p.available, Boolean(p.version && p.command));
    assert.doesNotMatch(p.command, /\.(cmd|ps1|bat)$|copilot-shim/i);
    assert.equal(p.modes[0].id, '');
    assert.ok(p.models.every((name) => typeof name === 'string'));
    assert.ok(!('key' in p || 'env' in p));
  }
});

test('only an advertised Codex option and an explicit choice enable review', async () => {
  const executable = { command: '/fixed/node', args: ['cli.js'] };
  for (const stream of ['stdout', 'stderr']) {
    const modes = await codexModes(executable, async (command, args, options) => {
      assert.equal(command, executable.command);
      assert.deepEqual(args, ['cli.js', '--help']);
      assert.equal(options.shell, false);
      return { [stream]: 'Options:\r\n    --approve-for-me\r\n        Review requests\r\n' };
    });
    assert.deepEqual(modes.map((m) => m.id), ['', 'read-only', 'review']);
    assert.equal(modes[2].label, 'Automatyczna weryfikacja');
    const provider = { ...codex, modes };
    assert.deepEqual(buildCommand(provider, {}, prompt).args, ['--', prompt]);
    assert.deepEqual(buildCommand(provider, { mode: 'read-only' }, prompt).args, [
      '--sandbox', 'read-only', '--', prompt,
    ]);
    assert.deepEqual(buildCommand(provider, { mode: 'review' }, prompt).args, [
      '--approve-for-me', '--', prompt,
    ]);
  }
  for (const other of [claude, google, copilot]) {
    assert.throws(() => buildCommand(other, { mode: 'review' }, prompt));
  }
});

test('Codex review stays unavailable when the exact flag is missing or help fails', async () => {
  const executable = { command: '/fixed/codex', args: [] };
  for (const text of ['', '--approve-for-me-later', 'Try --approve-for-me', null]) {
    const modes = await codexModes(executable, async () => {
      if (text === null) throw new Error('timeout');
      return { stdout: text };
    });
    assert.deepEqual(modes, await codexModes(null));
    assert.throws(() => buildCommand({ ...codex, modes }, { mode: 'review' }, prompt));
  }
});

test('Codex gets one argument per attachment, explicit effort and verbosity', () => {
  const result = buildCommand(
    codex,
    {
      model: 'test-model',
      mode: 'read-only',
      effort: 'high',
      verbose: true,
    },
    prompt,
    images,
  );
  assert.deepEqual(result, {
    command: codex.command,
    args: [
      '--model',
      'test-model',
      '--sandbox',
      'read-only',
      '-c',
      'model_reasoning_effort=high',
      '-c',
      'model_verbosity=high',
      ...images.map((p) => '--image=' + p),
      '--',
      prompt,
    ],
  });
  const selected = { ...codex, effortByModel: { test: ['low', 'medium'] } };
  assert.throws(() => buildCommand(selected, { model: 'test', effort: 'max' }, prompt));
  assert.doesNotThrow(() => buildCommand(selected, { model: 'test', effort: 'low' }, prompt));
});

test('Codex catalogue exposes visible model specs and matching top-level defaults only', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'loch-models-'));
  const cache = join(root, 'models_cache.json'),
    config = join(root, 'config.toml');
  t.after(async () => {
    await rm(cache, { force: true });
    await rm(config, { force: true });
    await rmdir(root);
  });
  assert.deepEqual((await codexCatalog(root)).models, []);
  await writeFile(
    cache,
    JSON.stringify({
      api_key: 'secret',
      models: [
        null,
        { visibility: 'hide', slug: 'secret' },
        { visibility: 'list', slug: '--secret' },
        {
          visibility: 'list',
          slug: 'alpha',
          display_name: 'Alpha',
          description: 'First',
          default_reasoning_level: 'high',
          default_verbosity: 'low',
          support_verbosity: true,
          context_window: 128000,
          max_context_window: 200000,
          base_instructions: 'secret',
          supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }, { effort: 'untrusted' }],
          input_modalities: ['text', 'image', 'secret'],
        },
        {
          visibility: 'list',
          slug: 'beta',
          display_name: '<secret>',
          context_window: -1,
          supported_reasoning_levels: [{ effort: 'low' }],
          support_verbosity: false,
        },
      ],
    }),
  );
  await writeFile(
    config,
    `model = "alpha" # top-level
model_reasoning_effort='low'
api_key="secret"
[profiles.test]
model="beta"
model_reasoning_effort="high"`,
  );
  const info = await codexCatalog(root);
  assert.deepEqual(info.models, ['alpha', 'beta']);
  assert.deepEqual(info.modelInfo.alpha, {
    source: 'cache',
    name: 'Alpha',
    description: 'First',
    context: 128000,
    maxContext: 200000,
    inputs: ['text', 'image'],
    supportsVerbosity: true,
    defaultEffort: 'high',
    defaultVerbosity: 'low',
  });
  assert.equal(info.modelInfo.beta.name, 'beta');
  assert.equal(info.modelInfo.beta.context, undefined);
  assert.equal(info.defaultModel, 'alpha');
  assert.equal(info.defaultEffort, 'low');
  assert.deepEqual(info.effortByModel.alpha, ['low', 'high']);
  assert.doesNotMatch(JSON.stringify(info), /secret|untrusted|api_key|base_instructions/);
  assert.throws(() => buildCommand({ ...codex, ...info }, { effort: 'max' }, prompt));
  assert.throws(() => buildCommand({ ...codex, ...info }, { model: 'beta', verbosity: 'high' }, prompt));
  for (const data of [
    '[project.local]\nmodel="beta"',
    'name="""\nmodel="alpha"\n"""',
    'model="secret"\nmodel_reasoning_effort="low"',
  ]) {
    await writeFile(config, data);
    const absent = await codexCatalog(root);
    assert.equal(absent.defaultModel, '');
    assert.equal(absent.defaultEffort, '');
  }
});

test('advanced Codex settings are bounded and apply only to the selected command', () => {
  const p = { ...codex, defaultModel: '' };
  for (const webSearch of ['disabled', 'cached', 'live']) {
    for (const verbosity of ['low', 'medium', 'high']) {
      assert.deepEqual(buildCommand(p, { webSearch, verbosity, verbose: true }, prompt).args, [
        '-c',
        'model_verbosity=' + verbosity,
        '-c',
        'web_search=' + webSearch,
        '--',
        prompt,
      ]);
    }
  }
  assert.deepEqual(buildCommand(p, {}, prompt).args, ['--', prompt]);
  for (const options of [
    { webSearch: 'live --flag' },
    { verbosity: 'on' },
    { deniedTools: ['Edit'] },
    { webSearch: null },
  ])
    assert.throws(() => buildCommand(p, options, prompt));
});

test('Claude limits models by effort and accepts only known tool denials', () => {
  const p = { ...claude, restrictTools: ['Edit', 'WebFetch'] };
  assert.equal(p.modelInfo.fable.source, 'docs');
  assert.ok(p.models.includes(p.modelInfo.fable.aliasFor));
  assert.deepEqual(buildCommand(p, { deniedTools: ['WebFetch', 'Edit', 'Edit'] }, prompt).args, [
    '--disallowedTools',
    'WebFetch,Edit',
    '--',
    prompt,
  ]);
  assert.throws(() => buildCommand(p, { model: 'claude-sonnet-4-6', effort: 'xhigh' }, prompt));
  assert.throws(() => buildCommand(p, { model: 'claude-haiku-4-5', effort: 'low' }, prompt));
  for (const deniedTools of ['Edit', ['Bash'], ['Edit --flag'], ['--flag'], ['*'], null])
    assert.throws(() => buildCommand(p, { deniedTools }, prompt));
  for (const config of [{ webSearch: 'live' }, { verbosity: 'low' }])
    assert.throws(() => buildCommand(p, config, prompt));
});

test('Codex discovery prefers healthy npm, falling back to WindowsApps in either PATH order', async () => {
  const npm = { command: 'C:/Apps/node.exe', args: ['C:/npm/node_modules/@openai/codex/bin/codex.js'] };
  const desktop = { command: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1\\codex.exe', args: [] };
  for (const candidates of [
    [npm, desktop],
    [desktop, npm],
  ]) {
    for (const broken of [null, npm, desktop]) {
      const attempts = [];
      const chosen = await probeCandidates('codex', candidates, async (command, args, options) => {
        attempts.push(command);
        assert.equal(options.shell, false);
        assert.equal(args.at(-1), '--version');
        if (command === broken?.command) throw new Error('inaccessible');
        return { stdout: 'codex-cli 0.177.4' };
      });
      assert.equal(chosen.command, broken === npm ? desktop.command : npm.command);
      assert.deepEqual(attempts, broken === npm ? [npm.command, desktop.command] : [npm.command]);
    }
    assert.equal(await probeCandidates('codex', candidates, async () => ({ stdout: 'invalid' })), undefined);
  }
});

test('Claude plan preserves a multiline task as a single positional argument', () => {
  assert.deepEqual(
    buildCommand(
      claude,
      {
        model: 'fable',
        mode: 'plan',
        effort: 'xhigh',
        verbose: true,
      },
      prompt,
      images,
    ).args,
    ['--model', 'fable', '--permission-mode', 'plan', '--effort', 'xhigh', '--verbose', '--', prompt],
  );
});

test('Google CLI variants keep the terminal interactive and preserve npm entry point', () => {
  const modes = [{ id: '' }, { id: 'plan' }];
  const agy = { ...google, cli: 'agy', modes, efforts: ['none', 'low', 'medium', 'high', 'xhigh', 'max'] };
  const gemini = { ...google, cli: 'gemini', args: ['cli.js'], modes, efforts: [] };
  assert.deepEqual(buildCommand(agy, { model: 'Gemini 3.8 Flash (High)' }, prompt).args, [
    '--model',
    'Gemini 3.8 Flash (High)',
    '--prompt-interactive',
    prompt,
  ]);
  assert.deepEqual(buildCommand(gemini, { mode: 'plan' }, prompt).args, [
    'cli.js',
    '--approval-mode',
    'plan',
    '--prompt-interactive',
    prompt,
  ]);
  for (const effort of agy.efforts) {
    assert.deepEqual(buildCommand(agy, { mode: 'plan', effort }, prompt).args, [
      '--mode',
      'plan',
      '--effort',
      effort,
      '--prompt-interactive',
      prompt,
    ]);
  }
  assert.throws(() => buildCommand(agy, { mode: 'accept-edits' }, prompt));
  assert.throws(() => buildCommand(gemini, { effort: 'max' }, prompt));
  assert.throws(() => buildCommand({ ...agy, modes: [{ id: '' }], efforts: [] }, { mode: 'plan' }, prompt));
});

test('Copilot runs interactively with plan and explicit effort', () => {
  assert.deepEqual(buildCommand(copilot, { mode: 'plan', effort: 'high' }, prompt).args, [
    '--mode',
    'plan',
    '--effort',
    'high',
    '--interactive',
    prompt,
  ]);
});

test('rejects unsupported settings, relative attachments and command overrides', () => {
  for (const provider of [codex, claude, google, copilot]) {
    assert.throws(() => buildCommand({ ...provider, available: false }, {}, prompt));
    for (const bad of [
      { mode: 'yolo' },
      { mode: 'acceptEdits' },
      { effort: 'custom' },
      { model: '--verbose' },
      { model: '\na' },
      { verbose: '1' },
    ]) {
      assert.throws(() => buildCommand(provider, bad, prompt));
    }
    assert.throws(() => buildCommand(provider, {}, prompt, ['relative.png']));
    const result = buildCommand(provider, { args: ['--yolo'], command: 'cmd.exe' }, prompt);
    assert.equal(result.command, provider.command);
    assert.equal(result.args.at(-1), prompt);
    assert.ok(!result.args.includes('--yolo'));
  }
});
