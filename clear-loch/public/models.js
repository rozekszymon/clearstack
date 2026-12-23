'use strict';
window.LochModels = (() => {
  const { t, lang } = window.I18N;
  const local = (pl, en) => (lang === 'en' ? en : pl);
  const $ = (id) => document.getElementById(id);
  const lookup = (map, key) => (map && Object.hasOwn(map, key) ? map[key] : undefined);
  const format = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'pl-PL');
  const cli = t('Domyślny z CLI');
  const details = {
    low: local('Zwięzłe', 'Concise'),
    medium: local('Standardowe', 'Balanced'),
    high: local('Rozbudowane', 'Detailed'),
  };
  const searches = {
    disabled: local('Wyłączone', 'Off'),
    cached: local('Z pamięci podręcznej', 'Cached'),
    live: local('Na żywo', 'Live'),
  };
  const inputs = {
    text: local('Tekst', 'Text'),
    image: local('Obrazy', 'Images'),
    audio: local('Dźwięk', 'Audio'),
  };
  const descriptions = {
    'Our most capable and intuitive model.': 'Najbardziej zaawansowany i intuicyjny model według producenta.',
    'Fast, go-to model for coding and everyday work.': 'Szybki model do programowania i codziennej pracy.',
    'Previous generation model for complex coding and professional work.':
      'Model poprzedniej generacji do złożonych zadań programistycznych i pracy specjalistycznej.',
    'Efficient model that excels at visual understanding and computer use.':
      'Wydajny model do analizy obrazów i obsługi komputera.',
    'Previous generation model for coding and everyday work.':
      'Model poprzedniej generacji do programowania i codziennej pracy.',
    'Legacy model for coding and everyday work.': 'Starszy model do programowania i codziennej pracy.',
    'Fast and affordable model for easier tasks.': 'Szybki, ekonomiczny model do prostszych zadań.',
    'Legacy fast model for simpler tasks.': 'Starszy, szybki model do prostszych zadań.',
  };
  function rows(container, entries) {
    const nodes = [];
    for (const [label, value] of entries) {
      if (!value) continue;
      const key = document.createElement('dt'),
        content = document.createElement('dd');
      key.textContent = label;
      content.textContent = value;
      nodes.push(key, content);
    }
    container.replaceChildren(...nodes);
  }
  function choices(control, items, names, current, fallback = cli) {
    control.replaceChildren(
      new Option(fallback, ''),
      ...items.map((id) => new Option(lookup(names, id) || id, id)),
    );
    control.disabled = !items.length;
    control.value = items.includes(current) ? current : '';
  }

  function configure(provider, original, strategy, efforts, color, accounts = [], folders = []) {
    const dialog = $('agentDialog'),
      model = $('model'),
      custom = $('custom');
    const mode = $('mode'),
      effort = $('effort'),
      verbose = $('verbose');
    const verbosity = $('verbosity'),
      web = $('webSearch'),
      instructions = $('instructions');
    const levels = provider.verbosityLevels || [],
      searchModes = provider.webSearchModes || [];
    const tools = provider.restrictTools || [],
      blocked = new Set(original.deniedTools || []);
    const review = strategy === 'review';
    const account = $('account'),
      access = $('access');
    const selectModel = () => (model.value === '*' ? custom.value.trim() : model.value);
    const effectiveModel = () => (model.value === '' ? provider.defaultModel : selectModel());
    const info = () => lookup(provider.modelInfo, effectiveModel()) || {};
    const setLabel = (id, value) => (dialog.querySelector('label[for="' + id + '"]').textContent = value);
    dialog.style.setProperty('--agent-color', color);
    setLabel('instructions', local('Instrukcje dla tego agenta', 'Instructions for this agent'));
    setLabel('verbosity', local('Długość odpowiedzi', 'Response detail'));
    setLabel('webSearch', local('Wyszukiwanie w sieci', 'Web search'));
    instructions.placeholder = local(
      'Np. Zacznij od testów. W podsumowaniu wymień zmienione pliki i ryzyka.',
      'For example, start with tests. List changed files and risks in your summary.',
    );
    instructions.value = original.instructions || '';
    instructions.oninput = () => {
      $('instructionLength').textContent = instructions.value.length + ' / ' + instructions.maxLength;
    };
    instructions.oninput();
    $('role').value = original.role;
    $('effectiveTitle').textContent = local('Następna sesja', 'Next session');
    model.replaceChildren(
      new Option(cli + (provider.defaultModel ? ' · ' + provider.defaultModel : ''), ''),
      ...provider.models.map((id) => new Option(id, id)),
      new Option(t('Inny model…'), '*'),
    );
    model.value = !original.model || provider.models.includes(original.model) ? original.model : '*';
    custom.value = model.value === '*' ? original.model : '';
    mode.replaceChildren(...provider.modes.map((m) => new Option(t(m.label), m.id)));
    mode.disabled = review;
    mode.value = review
      ? provider.modes.find((m) => ['read-only', 'plan'].includes(m.id))?.id || ''
      : original.mode;
    $('modelModeHint').hidden = !review;
    $('modelModeHint').textContent = mode.value
      ? local('Tryb ustalony przez analizę zespołu.', 'Mode set by team review.')
      : local(
          'Ten program otrzyma prośbę o samą analizę. Tryb standardowy pozostaje aktywny.',
          'This CLI receives review-only instructions. Its standard mode remains active.',
        );
    $('modelAdvanced').hidden = !levels.length && !searchModes.length;
    verbosity.parentElement.hidden = !levels.length;
    web.parentElement.hidden = !searchModes.length;
    choices(web, searchModes, searches, original.webSearch);
    $('modelVerbose').hidden = !provider.verbose || !!levels.length;
    verbose.checked = !!original.verbose;
    verbose.disabled = $('modelVerbose').hidden;
    $('detailHint').textContent =
      provider.id === 'codex'
        ? t('Bardziej szczegółowe odpowiedzi modelu.')
        : t('Pełniejszy zapis działań w terminalu.');

    $('modelTools').hidden = !tools.length;
    $('modelTools').querySelector('legend span').textContent = local(
      'Zablokuj wybrane narzędzia',
      'Block selected tools',
    );
    $('deniedTools').replaceChildren(
      ...tools.map((name) => {
        const label = document.createElement('label'),
          box = document.createElement('input');
        box.type = 'checkbox';
        box.value = name;
        box.checked = blocked.has(name);
        box.onchange = () => {
          if (box.checked) blocked.add(name);
          else blocked.delete(name);
          preview();
        };
        label.append(box, name);
        return label;
      }),
    );

    const own = accounts.filter((a) => a.provider === provider.id);
    $('accountField').hidden = !provider.accounts;
    account.replaceChildren(
      new Option(local('Domyślne na komputerze', 'Default on this computer'), ''),
      ...own.map((a) => new Option(a.name, a.id)),
    );
    account.value = own.some((a) => a.id === original.account) ? original.account : '';
    $('accessField').hidden = !provider.access;
    access.replaceChildren(
      new Option(local('Tylko projekt', 'Project only'), ''),
      new Option(local('Cały komputer', 'Whole computer'), 'computer'),
    );
    access.value = provider.access && original.access === 'computer' ? 'computer' : '';

    function preview() {
      $('accessNote').hidden = !access.value;
      $('accessNote').textContent =
        local('Agent sięgnie do: ', 'The agent can reach: ') +
        folders.join(', ') +
        local(
          '. To także prywatne pliki. Prośby o zgodę działają jak zwykle.',
          '. That includes private files. Permission prompts work as usual.',
        );
      $('powerHint').hidden = effort.value !== 'auto';
      $('powerHint').textContent = local(
        'Najwyższy poziom modelu. W grafie drobne etapy schodzą niżej, a każda poprawka wraca na maksimum. Szybciej zużywa limit konta.',
        'The highest level of the model. In a graph small stages step down and every retry returns to the maximum. Uses your quota faster.',
      );
      if (!review && provider.id === 'codex') {
        $('modelModeHint').hidden = mode.value !== 'review';
        $('modelModeHint').textContent = t('Codex może zapisywać w projekcie. Dodatkowe prośby oceni osobny model. Może je odrzucić i zużyć dodatkowe tokeny.');
      }
      const spec = info(),
        slug = effectiveModel();
      const defaultEffort = (!model.value && provider.defaultEffort) || spec.defaultEffort;
      const selectedEffort = effort.value || defaultEffort;
      const chosen = effort.value === 'auto' ? effort.selectedOptions[0].textContent : '';
      const selectedVerbosity = verbosity.value || spec.defaultVerbosity;
      const source = {
        cache: local('Lokalny katalog modeli', 'Local model catalog'),
        docs: local('Specyfikacja producenta', 'Provider specifications'),
        cli: local('Ustawienia CLI', 'CLI settings'),
      };
      $('modelSource').textContent = lookup(source, spec.source) || local('Wybór modelu', 'Model selection');
      $('modelName').textContent = spec.name || slug || (model.value === '*' ? t('Inny model…') : cli);
      $('modelDescription').textContent =
        (lang === 'en' ? spec.description : lookup(descriptions, spec.description)) ||
        (spec.aliasFor
          ? 'Alias · ' + spec.aliasFor + local(' w Anthropic API', ' on the Anthropic API')
          : '');
      const tokens = (n) => n > 0 && format.format(n);
      rows($('modelFacts'), [
        [
          local('Tryby CLI', 'CLI modes'),
          !spec.source && provider.modes.map((item) => t(item.label)).join(' · '),
        ],
        [
          local('Poziomy mocy', 'Effort levels'),
          !spec.source && !effort.disabled && effort.options.length - (provider.auto ? 2 : 1),
        ],
        [local('Blokady narzędzi', 'Tool controls'), !spec.source && tools.length],
        [local('Kontekst (tokeny)', 'Context (tokens)'), tokens(spec.context)],
        [local('Maks. kontekst', 'Max context'), spec.maxContext > spec.context && tokens(spec.maxContext)],
        [local('Maks. odpowiedź', 'Max output'), tokens(spec.maxOutput)],
        [local('Dane wejściowe', 'Model input'), spec.inputs?.map((v) => lookup(inputs, v) || v).join(', ')],
      ]);
      rows($('modelEffective'), [
        [t('Tryb pracy'), mode.selectedOptions[0]?.textContent],
        [
          t('Moc rozumowania'),
          chosen || lookup(efforts, selectedEffort) || selectedEffort || effort.options[0].textContent,
        ],
        [
          local('Odpowiedzi', 'Responses'),
          levels.length && !verbosity.disabled && (lookup(details, selectedVerbosity) || cli),
        ],
        [
          local('Szczegóły w terminalu', 'Verbose output'),
          !verbose.disabled && (verbose.checked ? local('Tak', 'On') : local('Domyślnie', 'Default')),
        ],
        [local('Wyszukiwanie', 'Search'), searchModes.length && web.selectedOptions[0]?.textContent],
        [
          local('Blokady LOCH', 'Blocked by LOCH'),
          tools.length && ([...blocked].join(', ') || local('Brak', 'None')),
        ],
      ]);
      $('searchHint').hidden = web.value !== 'live';
      $('searchHint').textContent = local(
        'Wyszukiwarka agenta uzyska bezpośredni dostęp do internetu.',
        'The agent’s search tool will have direct web access.',
      );
      $('toolHint').hidden = !blocked.has('Bash');
      $('toolHint').textContent = local(
        'Blokada Bash może uniemożliwić agentowi pisanie na kanale LOCH.',
        'Blocking Bash may prevent the agent from posting to the LOCH channel.',
      );
      $('modelNote').textContent = !slug
        ? local(
            'Model i jego limity określi program przy starcie sesji.',
            'The CLI resolves the model and its limits when the session starts.',
          )
        : spec.source === 'cache'
          ? local(
              'Limity pochodzą z katalogu CLI. Ustawienia projektu i sesji mogą zmienić wartości domyślne.',
              'Limits come from the CLI catalog. Project and session settings can override user defaults.',
            )
          : local(
              'Modele i limity zależą od konta i dostawcy. Program sprawdzi dostęp po uruchomieniu.',
              'Models and limits depend on your account and provider. The CLI checks access at launch.',
            );
    }
    function refresh(effortValue, verbosityValue) {
      custom.hidden = model.value !== '*';
      const available = lookup(provider.effortByModel, effectiveModel()) || provider.efforts;
      choices(effort, available, efforts, effortValue, available.length ? t('Domyślna') : t('Ustawia model'));
      if (provider.auto) {
        effort.add(new Option(local('Automatyczna (maksimum)', 'Automatic (maximum)'), 'auto'), 1);
        effort.disabled = false;
        if (effortValue === 'auto') effort.value = 'auto';
      }
      const supported = info().supportsVerbosity !== false;
      choices(
        verbosity,
        supported ? levels : [],
        details,
        verbosityValue,
        supported ? cli : t('Ustawia model'),
      );
      preview();
    }
    refresh(original.effort, original.verbosity || (original.verbose ? 'high' : ''));
    model.onchange = custom.oninput = () => refresh(effort.value, verbosity.value);
    mode.onchange = effort.onchange = account.onchange = access.onchange = verbose.onchange = verbosity.onchange = web.onchange = preview;
    const reset = $('modelReset');
    reset.querySelector('span').textContent = local('Domyślne modelu', 'Model defaults');
    reset.title = local(
      'Przywróć domyślny model, moc i długość odpowiedzi.',
      'Restore the default model, reasoning effort and response detail.',
    );
    reset.onclick = () => {
      model.value = '';
      refresh('', '');
    };
    return () => ({
      ...original,
      role: $('role').value,
      instructions: instructions.value.trim(),
      model: selectModel(),
      mode: review ? original.mode : mode.value,
      effort: effort.value,
      verbose: !verbose.disabled && verbose.checked,
      verbosity: verbosity.value,
      webSearch: web.value,
      deniedTools: [...blocked],
      account: account.value,
      access: access.value,
    });
  }
  return { configure };
})();
