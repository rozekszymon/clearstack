'use strict';
import { LochFlow, readDecision, answerDecision, samePrompt, readUsage } from './flow.js';
const { t: tr, lang } = window.I18N,
  english = lang === 'en';
const $ = (id) => document.getElementById(id);
const token = document.querySelector('meta[name=session]').content;
let meta,
  project,
  team,
  rooms = [],
  active = null,
  member = '',
  page = '',
  busy = false,
  requestId = '',
  toaster,
  serial = 0;
let drafts = new Map(),
  files = [],
  source = null,
  pictures = [],
  terminal = null;
const saved = localStorage;
const titles = {
  create: tr('Nowe zadanie'),
  history: tr('Sesje'),
  inbox: tr('Do decyzji'),
  room: tr('Sesja'),
  prefs: tr('Ustawienia'),
};
const labels = { codex: 'Codex', claude: 'Claude', gemini: 'Gemini', copilot: 'Copilot' };
const roles = {
  codex: tr('Kod i integracja'),
  claude: tr('Analiza i weryfikacja'),
  gemini: tr('Referencje i obrazy'),
  copilot: tr('Przegląd kodu'),
};
const colors = { codex: '#73e4c3', claude: '#f3a47e', gemini: '#88adff', copilot: '#bba2ff' };
const efforts = {
  none: tr('Bez rozumowania'),
  minimal: english ? 'Minimal' : 'Minimalna',
  low: tr('Niska'),
  medium: tr('Średnia'),
  high: tr('Wysoka'),
  xhigh: tr('Bardzo wysoka'),
  max: tr('Maksymalna'),
  ultra: 'Ultra',
  persistent: 'Persistent',
};
const status = {
  running: tr('Otwarta'),
  waiting: tr('Czeka na Ciebie'),
  external: tr('Starsza sesja'),
  archived: tr('Archiwum'),
  failed: tr('Błąd startu'),
  exited: tr('Zakończona'),
};
const running = (m) => ['running', 'waiting'].includes(m.state);
const state = (r) =>
  ['waiting', 'running', 'failed', 'external', 'exited', 'archived'].find((s) =>
    r.members.some((m) => m.state === s),
  );
const projectFor = (r) => meta.projects.find((p) => p.id === r.project);
const baseId = (id) => id.replace(/[2-8]$/, '');
const provider = (id) => meta.providers.find((p) => p.id === baseId(id));
const who = (id) =>
  Object.hasOwn(labels, baseId(id)) ? labels[baseId(id)] + (baseId(id) === id ? '' : ' ' + id.slice(-1)) : id;
const el = (tag, cls = '', text = '') => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
};
function icon(n) {
  const i = el('i');
  i.dataset.i = n;
  i.setAttribute('aria-hidden', 'true');
  i.style.setProperty('--icon', 'url(/icons/' + n + '.svg)');
  return i;
}
for (const i of document.querySelectorAll('i[data-i]')) i.replaceWith(icon(i.dataset.i));
const button = (cls, fn, title = '') => {
  const b = el('button', cls);
  b.type = 'button';
  b.onclick = fn;
  if (title) {
    b.title = title;
    b.setAttribute('aria-label', title);
  }
  return b;
};
function avatar(id) {
  id = baseId(id);
  const n = el('span', 'avatar ' + id);
  if (id === 'claude' || id === 'gemini' || id === 'hub') {
    const shape =
      id === 'claude'
        ? Array.from(
            { length: 14 },
            (_, i) =>
              '<path d="M16 16l0 -' +
              (12 + (i % 3)) +
              '" transform="rotate(' +
              (i * 360) / 14 +
              ' 16 16)" stroke="currentColor" stroke-width="2.9" stroke-linecap="round"/>',
          ).join('')
        : id === 'gemini'
          ? '<path fill="currentColor" d="M16 0Q18 14 32 16Q18 18 16 32Q14 18 0 16Q14 14 16 0Z"/>'
          : '<path fill="currentColor" d="M1 9 16 1l15 8-15 8zm0 4 15 8 15-8v4l-15 8-15-8zm0 7 15 8 15-8v4l-15 8-15-8z"/>';
    n.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true">' + shape + '</svg>';
  } else n.append(icon(id === 'copilot' ? 'bot' : 'square-terminal'));
  return n;
}
function toast(text) {
  const n = $('toast');
  (document.querySelector('dialog[open]') || document.body).append(n);
  n.textContent = text;
  n.hidden = false;
  clearTimeout(toaster);
  toaster = setTimeout(() => (n.hidden = true), 5500);
}
window.addEventListener('unhandledrejection', (e) =>
  toast(e.reason.message || tr('Operacja się nie udała.')),
);
async function api(name, data = {}) {
  const result = await fetch('/api/' + name, {
    method: 'POST',
    signal: ['read', 'rooms'].includes(name) ? AbortSignal.timeout(15000) : undefined,
    headers: { 'Content-Type': 'application/json', 'X-Loch-Token': token },
    body: JSON.stringify(data),
  });
  const reply = await result.json();
  if (!result.ok) throw Error(tr(reply.error || tr('Sprawdź połączenie z LOCH.')));
  return reply;
}
function go(next) {
  roomRequest++;
  if (next !== 'room')
    history.replaceState(
      null,
      '',
      next === 'history' ? '#sessions' : next === 'inbox' ? '#approvals' : location.pathname,
    );
  serial++;
  closeTerminal();
  page = next;
  for (const key of Object.keys(titles)) $(key).hidden = key !== page;
  for (const [id, key] of Object.entries({
    new: 'create',
    sessions: 'history',
    decisions: 'inbox',
    preferences: 'prefs',
  }))
    $(id).classList.toggle('active', key === next);
  $('pageName').textContent = titles[next];
  $('room').classList.remove('big');
  menu(false);
  if (next === 'history') historyList();
  if (next === 'inbox') pendingList();
  if (next === 'prefs') prefs();
  window.scrollTo(0, 0);
}
function menu(show) {
  $('rail').classList.toggle('open', show);
  $('scrim').hidden = !show;
}
$('menu').onclick = () => menu(true);
$('scrim').onclick = () => menu(false);
$('sessions').onclick = () => {
  $('filter').value = 'all';
  go('history');
};
$('new').onclick = () => (project ? go('create') : addProject());
$('decisions').onclick = () => go('inbox');
$('preferences').onclick = () => go('prefs');
$('badge').onclick = () => {
  if ($('decisions').classList.contains('pending')) go('inbox');
  else {
    $('filter').value = 'running';
    go('history');
  }
};
$('filter').onchange = historyList;
$('searchHistory').oninput = historyList;
$('backHistory').onclick = () => go('history');
for (const btn of document.querySelectorAll('.close')) btn.onclick = () => btn.closest('dialog').close();
function drawProjects() {
  $('projects').replaceChildren(
    ...meta.projects.map((p) => {
      const b = button(
        'nav' + (project?.id === p.id ? ' selected' : ''),
        () => choose(meta.projects.find((next) => next.id === p.id)),
        p.path,
      );
      b.append(el('span', 'letter', p.name[0].toUpperCase()), el('span', 'truncate', p.name));
      if (p === project) b.append(icon('check'));
      return b;
    }),
  );
  $('projectInfo').textContent = project?.name || tr('Dodaj projekt');
  $('branch').replaceChildren();
  $('branch').hidden = !project?.branch;
  if (project?.branch) $('branch').append(icon('git-branch'), el('span', 'truncate', project.branch));
  $('studio').hidden = !project?.vfx;
}
function choose(p) {
  if (busy) return;
  if (project) drafts.set(project.id, { text: $('task').value, files, requestId, source });
  project = p;
  if (!p) {
    drawProjects();
    go('prefs');
    return addProject();
  }
  saved.project = p.id;
  const draft = drafts.get(p.id);
  $('task').value = draft?.text || '';
  files = draft?.files || [];
  requestId = draft?.requestId || '';
  setContext(draft?.source || null);
  team = meta.providers.map((a) => {
    const s = p.settings.find((s) => s.id === a.id) || {
      id: a.id,
      role: tr(roles[a.id]),
      model: '',
      verbose: false,
      effort: '',
      mode: '',
      enabled: ['codex', 'claude'].includes(a.id),
    };
    return { ...s, enabled: a.available && s.enabled };
  });
  team.push(
    ...p.settings
      .filter((s) => baseId(s.id) !== s.id && provider(s.id))
      .map((s) => ({ ...s, enabled: provider(s.id).available && s.enabled })),
  );
  $('strategy').value = p.strategy;
  drawProjects();
  drawTeam();
  gallery();
  go('create');
}
function addProject() {
  $('projectTitle').value = $('path').value = '';
  $('browse').hidden = !meta.folderBrowser && !meta.picker;
  $('pickStatus').hidden = true;
  $('projectDialog').showModal();
  menu(false);
}
$('import').onclick = $('addProject').onclick = addProject;
const cleanPath = (value) => value.trim().replace(/^"|"$/g, '');
let folder = null,
  folderTicket = 0;
const picker = $('foldersDialog');
function showFolderStatus(message = '') {
  $('folderMessage').hidden = !message;
  $('folderMessage').textContent = message;
}
function folderRows() {
  const list = $('folderItems');
  if (!folder) return;
  const search = $('folderFilter').value.toLocaleLowerCase().trim();
  const entries = folder.entries.filter((name) => name.toLocaleLowerCase().includes(search));
  const dir = folder.path.endsWith(folder.separator) ? folder.path : folder.path + folder.separator;
  const rows = document.createDocumentFragment();
  for (const name of entries) {
    const b = button('nav', () => visitFolder(dir + name), name);
    b.append(icon('folder'), el('span', '', name), icon('chevron-right'));
    rows.append(b);
  }
  if (!entries.length)
    rows.append(
      el('p', 'muted small', search ? tr('Brak pasujących podfolderów.') : tr('Brak podfolderów.')),
    );
  list.replaceChildren(rows);
  list.scrollTop = 0;
}
async function visitFolder(path) {
  const ticket = ++folderTicket;
  $('folderUse').disabled = $('folderUp').disabled = true;
  $('folderItems').inert = true;
  $('folderLocation').value = path;
  showFolderStatus(tr('Wczytuję foldery…'));
  try {
    const listing = await api('folders', { path });
    if (ticket !== folderTicket || !picker.open) return;
    folder = listing;
    $('folderLocation').value = folder.path;
    $('folderLocation').scrollLeft = $('folderLocation').scrollWidth;
    $('folderFilter').value = '';
    $('places').replaceChildren(
      ...folder.shortcuts.map((s) => {
        const b = button('btn' + (s.path === folder.path ? ' here' : ''), () => visitFolder(s.path), s.path);
        b.append(
          icon(s.name === 'Dom' ? 'house' : s.name === 'Pulpit' ? 'monitor' : 'hard-drive'),
          tr(s.name),
        );
        return b;
      }),
    );
    $('folderUp').disabled = !folder.parent;
    $('folderUse').disabled = !folder.selectable;
    showFolderStatus(folder.selectable ? '' : tr('Wybierz folder wewnątrz dysku.'));
    folderRows();
  } catch (e) {
    if (ticket !== folderTicket || !picker.open) return;
    if (!folder && path) {
      await visitFolder('');
      if (ticket + 1 !== folderTicket || !picker.open) return;
    }
    if (folder) {
      $('folderLocation').value = folder.path;
      $('folderUp').disabled = !folder.parent;
      $('folderUse').disabled = !folder.selectable;
    }
    showFolderStatus(e.message);
  } finally {
    if (ticket === folderTicket) $('folderItems').inert = false;
  }
}
$('folderFilter').oninput = folderRows;
$('folderUp').onclick = () => folder?.parent && visitFolder(folder.parent);
$('folderGo').onclick = () => visitFolder(cleanPath($('folderLocation').value));
$('folderLocation').oninput = () => {
  ++folderTicket;
  $('folderItems').inert = false;
  $('folderUp').disabled = !folder?.parent;
  $('folderUse').disabled = !folder?.selectable || folder.path !== $('folderLocation').value;
  showFolderStatus();
};
$('folderLocation').onkeydown = (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('folderGo').click();
  }
};
$('folderUse').onclick = () => {
  if (folder?.selectable && folder.path === $('folderLocation').value) {
    $('path').value = folder.path;
    picker.close();
    $('projectTitle').focus();
  }
};
picker.onclose = () => {
  ++folderTicket;
  folder = null;
};
$('projectDialog').onclose = () => {
  ++folderTicket;
};
$('browse').onclick = async () => {
  const path = cleanPath($('path').value);
  if (meta.folderBrowser) {
    $('places').replaceChildren();
    $('folderItems').replaceChildren();
    $('folderFilter').value = '';
    picker.showModal();
    await visitFolder(path);
    return;
  }
  const ticket = ++folderTicket;
  $('browse').disabled = true;
  $('pickStatus').hidden = false;
  $('pickStatus').textContent = tr(
    'Wybór folderu otwiera się w osobnym oknie Windows. Jeśli go nie widzisz, użyj Alt+Tab.',
  );
  try {
    const r = await api('pick');
    if (ticket !== folderTicket || !$('projectDialog').open) return;
    if (r.path) {
      $('path').value = r.path;
      $('pickStatus').hidden = true;
    } else $('pickStatus').textContent = tr('Anulowano wybór folderu.');
  } catch {
    if (ticket === folderTicket)
      $('pickStatus').textContent = tr(
        'Okno Windows nie odpowiedziało. Możesz wkleić ścieżkę z Eksploratora.',
      );
  } finally {
    $('browse').disabled = false;
  }
};
$('add').onclick = async () => {
  const data = await api('import', {
    path: cleanPath($('path').value),
    name: $('projectTitle').value,
  });
  meta.projects = data.projects;
  $('projectDialog').close();
  choose(meta.projects.find((p) => p.id === data.id));
};
$('projectInfo').onclick = () => {
  if (!project) return addProject();
  $('projectName').textContent = project.name;
  $('folderName').textContent = project.path;
  $('projectDetails').showModal();
};
$('copyPath').onclick = async () => {
  await navigator.clipboard.writeText(project.path);
  toast(tr('Skopiowano ścieżkę.'));
};
$('showProject').onclick = () => {
  $('projectDetails').close();
  $('filter').value = 'project';
  go('history');
};

function drawFlow(target, list, room = false) {
  LochFlow.stop(target);
  target.replaceChildren();
  if (!list.length) {
    target.append(el('span', 'muted', tr('Włącz agenta w zespole.')));
    return;
  }
  const nodes = [...list];
  nodes.splice(Math.ceil(nodes.length / 2), 0, { id: 'hub' });

  for (const n of nodes) {
    const node = button('node ' + n.id, () =>
      room ? tab(n.id === 'hub' ? 'chat' : n.id) : n.id === 'hub' ? $('strategy').focus() : configure(n.id),
    );
    node.append(avatar(n.id), el('span', '', n.id === 'hub' ? 'LOCH' : who(n.id)));
    if (room && n.state) node.append(el('span', 'dot ' + n.state));
    target.append(node);
  }
  LochFlow.connect(target, nodes, colors, room);
}
function drawTeam() {
  $('agents').replaceChildren(
    ...team.map((s) => {
      const a = provider(s.id),
        box = el('div', 'member' + (s.enabled ? ' enabled' : '') + (a.available ? '' : ' unavailable'));
      const row = el('div', 'row'),
        details = button('meta', () => configure(s.id));
      details.disabled = !a.available;
      const selectedModel = s.model || a.defaultModel;
      const mode =
        project.strategy === 'review'
          ? a.modes.find((x) => ['plan', 'read-only'].includes(x.id))
          : a.modes.find((x) => x.id === s.mode);
      const hint = [
        selectedModel,
        efforts[s.effort || (!s.model && a.defaultEffort) || a.modelInfo?.[selectedModel]?.defaultEffort],
        mode?.id ? tr(mode.label) : '',
        s.verbose || s.verbosity === 'high' ? tr('Szczegóły') : '',
      ]
        .filter(Boolean)
        .join(' · ');
      details.append(
        el('b', '', baseId(s.id) === s.id ? a.name : who(s.id)),
        el(
          'span',
          'summary truncate',
          a.available ? hint || (s.role === roles[baseId(s.id)] ? tr(s.role) : s.role) : tr('Brak programu'),
        ),
      );
      details.title = [s.role, hint].filter(Boolean).join(' · ');
      row.append(avatar(s.id), details);
      if (a.available) {
        const cfg = button('iconbtn', () => configure(s.id), tr('Ustawienia · ') + a.name);
        cfg.dataset.settings = s.id;
        cfg.append(icon('sliders-horizontal'));
        const toggle = el('input');
        toggle.type = 'checkbox';
        toggle.checked = s.enabled;
        toggle.setAttribute('aria-label', tr('Włącz ') + a.name);
        toggle.onchange = () =>
          save(
            team.map((v) => (v === s ? { ...s, enabled: toggle.checked } : v)),
            project.strategy,
          );
        row.append(cfg, toggle);
      } else row.append(install(a));
      if (baseId(s.id) !== s.id) {
        const rm = button(
          'iconbtn',
          () =>
            save(
              team.filter((item) => item !== s),
              project.strategy,
            ),
          tr('Usuń agenta'),
        );
        rm.append(icon('x'));
        row.append(rm);
      }
      box.append(row);
      return box;
    }),
  );
  const selected = team.filter((s) => s.enabled);
  $('picked').textContent = selected.length + (english ? ' of ' : ' z ') + '8';
  $('duplicate').disabled = team.length >= meta.providers.length + 7 || selected.length >= 8;
  drawFlow($('preview'), selected);
  const notes = {
    team: tr('Pierwszy agent koordynuje pracę. Pozostali sprawdzają rozwiązanie.'),
    parallel: tr('Agenci dzielą zadanie i pracują równolegle nad osobnymi plikami.'),
    review: tr('Zespół porównuje propozycje i opisuje ryzyka. Bez zmian w projekcie.'),
  };
  $('strategyNote').textContent =
    selected.length === 1 && project.strategy === 'team'
      ? tr('Agent pracuje samodzielnie i publikuje wynik w kanale LOCH.')
      : notes[project.strategy];
  update();
}
async function save(next, strategy) {
  if (busy) return false;
  if (next.filter((x) => x.enabled).length > 8) {
    drawTeam();
    toast(english ? 'Select up to 8 agents per task.' : 'Wybierz do 8 agentów na zadanie.');
    return false;
  }
  const id = project.id;
  $('agents').inert = true;
  $('strategy').disabled = true;
  $('launch').disabled = true;
  try {
    const reply = await api('settings', { project: id, team: next, strategy });
    if (id !== project.id) return false;
    meta.projects = reply.projects;
    project = meta.projects.find((p) => p.id === id);
    team = project.settings;
    requestId = '';
    drawTeam();
    return true;
  } finally {
    $('agents').inert = false;
    $('strategy').disabled = false;
    $('strategy').value = project.strategy;
    drawTeam();
  }
}
$('strategy').onchange = () => save(team, $('strategy').value);
$('duplicate').onclick = () => {
  const dialog = $('copies');
  $('copiesHelp').textContent = english
    ? 'Up to 8 agents per task. Each instance has its own model, role and terminal. Instances share your account limits.'
    : 'Do 8 agentów w zadaniu. Każdy ma osobny model, rolę i terminal. Instancje korzystają ze wspólnego limitu konta.';
  $('copyOptions').replaceChildren(
    ...meta.providers
      .filter((a) => a.available)
      .map((a) => {
        const num = [2, 3, 4, 5, 6, 7, 8].find((n) => !team.some((s) => s.id === a.id + n));
        const choice = button('entry card', async () => {
          if (!num) return;
          const id = a.id + num;
          const first = team.find((s) => s.id === a.id);
          if (
            await save(
              [
                ...team,
                {
                  ...first,
                  id,
                  role: english ? 'Independent review' : 'Niezależna weryfikacja',
                  enabled: true,
                },
              ],
              project.strategy,
            )
          ) {
            dialog.close();
            configure(id);
          }
        });
        choice.disabled = !num;
        const text = el('div');
        text.append(
          el('strong', '', a.name + (a.id === 'codex' ? ' / GPT' : '')),
          el('p', 'muted small', num ? who(a.id + num) : '8 / 8'),
        );
        choice.append(avatar(a.id), text, icon('plus'));
        return choice;
      }),
  );
  dialog.showModal();
};
function configure(id) {
  const a = provider(id),
    s = team.find((x) => x.id === id);
  if (!a.available || !s || busy) return;
  $('agentName').replaceChildren(avatar(id), baseId(id) === id ? a.name : who(id));
  $('agentInfo').textContent =
    a.cli +
    ' ' +
    a.version +
    ' · ' +
    project.name +
    (a.id === 'gemini'
      ? english
        ? ' · Sign in to Google in the terminal if prompted.'
        : ' · Przy pierwszym starcie zaloguj się do Google w terminalu.'
      : '');
  const readSettings = window.LochModels.configure(a, s, project.strategy, efforts, colors[a.id]);
  $('saveAgent').onclick = async function submit() {
    const config = readSettings();
    if (!$('custom').hidden && !config.model) return toast(tr('Wpisz identyfikator modelu.'));
    $('saveAgent').disabled = true;
    try {
      if (
        (await save(
          team.map((item) => (item.id === id ? config : item)),
          project.strategy,
        )) &&
        $('saveAgent').onclick === submit
      )
        $('agentDialog').close();
    } finally {
      $('saveAgent').disabled = false;
    }
  };
  $('agentDialog').showModal();
  $('agentDialog').querySelector('.modelBody').scrollTop = 0;
}
function install(a) {
  const link = el('a', 'flex', tr('Instalacja'));
  link.append(icon('arrow-up-right'));
  link.target = '_blank';
  link.rel = 'noopener';
  link.href = a.installUrl;
  return link;
}
function update() {
  $('length').textContent = $('task').value.length + ' / 5000';
  $('count').textContent = files.length + ' / 8';
  const n = team.filter((a) => a.enabled).length;
  $('launch').disabled =
    busy ||
    !$('task').value.trim() ||
    !n ||
    !project.exists ||
    $('agents').inert ||
    !!(source && !source.text.trim());
  $('launch').querySelector('span').textContent = busy
    ? tr('Otwieram sesje…')
    : n === 2
      ? tr('Uruchom duet')
      : n === 1
        ? tr('Uruchom agenta')
        : tr('Uruchom zespół');
  $('footnote').textContent = project.exists
    ? tr('Każda sesja korzysta z limitu wybranego konta.')
    : tr('Folder niedostępny. Sprawdź ścieżkę projektu.');
}
$('task').oninput = () => {
  requestId = '';
  update();
};
function setContext(value) {
  source = value;
  $('handoff').hidden = !value;
  $('contextText').value = value?.text || '';
  $('contextText').parentElement.open = false;
  $('fromRoom').textContent = value?.title || '';
  $('contextHint').textContent = tr(
    'Nowa sesja otrzyma ten kontekst i wybrane screeny. Zgody pozostają w poprzedniej sesji.',
  );
  $('taskLabel').textContent = value ? tr('Następny krok') : tr('Zadanie');
}
$('contextText').oninput = () => {
  if (source) source.text = $('contextText').value;
  requestId = '';
  update();
};
$('detach').onclick = () => {
  setContext(null);
  requestId = '';
  update();
};
function thumb(item, index, editable, onRemove) {
  const wrap = el('div', 'thumb'),
    open = button(
      '',
      () => {
        const v = $('viewer');
        v.classList.remove('full');
        v.querySelector('img').src = item.url;
        $('fileName').textContent = item.file.name;
        v.showModal();
      },
      tr('Powiększ screen ') + (index + 1),
    );
  const img = new Image();
  img.src = item.url;
  img.alt = item.file.name;
  open.append(img);
  wrap.append(open, el('small', '', String(index + 1)));
  if (editable) {
    const remove = button(
      'remove',
      () => {
        if (onRemove) return onRemove(item);
        if (busy) return;
        URL.revokeObjectURL(item.url);
        files.splice(index, 1);
        requestId = '';
        gallery();
      },
      tr('Usuń screen ') + (index + 1),
    );
    remove.append(icon('x'));
    wrap.append(remove);
  }
  return wrap;
}
$('viewer').querySelector('img').onclick = () => $('viewer').classList.toggle('full');
function gallery() {
  $('gallery').replaceChildren(...files.map((f, i) => thumb(f, i, true)));
  update();
}
function attach(items) {
  if (busy || page !== 'create' || document.querySelector('dialog[open]')) return;
  const before = files.length;
  addScreens(files, items);
  if (files.length !== before) requestId = '';
  gallery();
}
function addScreens(list, items) {
  for (const file of items) {
    if (list.length >= 8) {
      toast(tr('Maksymalnie 8 screenów.'));
      break;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size) {
      toast(tr('Wybierz PNG, JPG lub WebP.'));
      continue;
    }
    if (file.size > 10 * 1024 ** 2 || list.reduce((n, f) => n + f.file.size, file.size) > 32 * 1024 ** 2) {
      toast(tr('Limit to 10 MB na plik i 32 MB łącznie.'));
      continue;
    }
    list.push({ file, url: URL.createObjectURL(file) });
  }
}
$('drop').onclick = () => $('files').click();
$('files').onchange = (e) => {
  attach(e.target.files);
  e.target.value = '';
};
document.onpaste = (e) => {
  if (page === 'create' && e.clipboardData?.files.length) {
    e.preventDefault();
    attach(e.clipboardData.files);
  }
};
document.ondragover = (e) => {
  if (e.dataTransfer.types.includes('Files')) {
    e.preventDefault();
    if (page === 'create') $('drop').classList.add('over');
  }
};
document.ondragleave = (e) => {
  if (!e.relatedTarget) $('drop').classList.remove('over');
};
document.ondrop = (e) => {
  if (e.dataTransfer.files.length) {
    e.preventDefault();
    $('drop').classList.remove('over');
    attach(e.dataTransfer.files);
  }
};
async function encode({ file }) {
  let img;
  try {
    img = await createImageBitmap(file);
  } catch {
    throw Error(tr('Nie można odczytać obrazu ') + file.name);
  }
  const size = img.width * img.height;
  img.close();
  if (size > 32e6) throw Error(tr('Wybierz obraz do 32 megapikseli.'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(Error(tr('Dodaj screen ponownie.')));
    reader.readAsDataURL(file);
  });
}
$('launch').onclick = async () => {
  if (busy || $('launch').disabled) return;
  busy = true;
  $('task').readOnly = true;
  $('handoff').inert = true;
  $('agents').inert = true;
  $('strategy').disabled = true;
  update();
  try {
    requestId ||= crypto.randomUUID().replaceAll('-', '');
    const result = await api('launch', {
      project: project.id,
      team,
      strategy: project.strategy,
      task: $('task').value,
      context: source ? { room: source.room, text: source.text } : undefined,
      requestId,
      lang,
      images: await Promise.all(files.map(encode)),
    });
    $('task').value = '';
    setContext(null);
    files.forEach((f) => URL.revokeObjectURL(f.url));
    files = [];
    requestId = '';
    drafts.delete(project.id);
    gallery();
    await openRoom(result.id);
  } finally {
    busy = false;
    $('task').readOnly = false;
    $('handoff').inert = false;
    $('agents').inert = false;
    $('strategy').disabled = false;
    update();
  }
};

let oldRooms = '',
  previous = new Set();
function waiting() {
  return rooms.flatMap((r) => r.members.filter((m) => m.state === 'waiting').map((m) => ({ r, m })));
}
const when = (r) =>
  !r.created
    ? '—'
    : new Date(r.created).toLocaleString(english ? 'en-GB' : 'pl-PL', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
function empty(text) {
  const n = el('div', 'empty');
  n.append(icon('inbox'), el('p', '', text));
  return n;
}
function historyList() {
  const filter = $('filter').value;
  const normalize = (s) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replaceAll('ł', 'l');
  const words = normalize($('searchHistory').value).split(/\s+/).filter(Boolean);
  const list = rooms.filter((r) => {
    if (
      !(
        filter === 'all' ||
        (filter === 'project' && r.project === project?.id) ||
        (filter === 'old' && r.external) ||
        (filter === 'running' && r.members.some(running))
      )
    )
      return false;
    const content = normalize(
      [
        r.id,
        r.topic,
        r.title,
        r.last?.body,
        r.excerpt,
        projectFor(r)?.name,
        ...r.members.map((m) => who(m.id)),
      ].join(' '),
    );
    return words.every((w) => content.includes(w));
  });
  $('found').textContent = list.length + ' / ' + rooms.length;
  $('historyList').replaceChildren(
    ...list.map((r) => {
      const b = button('entry card sessionCard', () => openRoom(r.id)),
        text = el('div');
      const top = el('div', 'row'),
        metaRow = el('div', 'flex small muted');
      const badge = el('span', 'flex small ' + state(r));
      badge.append(el('span', 'dot ' + state(r)), status[state(r)]);
      top.append(el('strong', '', r.title), badge);
      metaRow.append(
        el('span', '', projectFor(r)?.name),
        el('span', '', when({ created: r.updated })),
        el('span', '', r.members.map((m) => who(m.id)).join(', ')),
      );
      for (const [name, n] of [
        ['messages-square', r.messageCount + (r.more ? '+' : '')],
        ['paperclip', r.pictures],
      ]) {
        if (!n || n === '0') continue;
        const tag = el('span', 'flex');
        tag.append(icon(name), String(n));
        metaRow.append(tag);
      }
      text.append(top);
      if (r.excerpt || r.last) {
        const snippet = el('p', 'excerpt');
        if (!r.excerpt) snippet.append(el('span', '', who(r.last.agent) + ' · '));
        snippet.append(r.excerpt || r.last?.body);
        text.append(snippet);
      }
      text.append(metaRow);
      b.append(text, icon('chevron-right'));
      return b;
    }),
  );
  if (!list.length) $('historyList').append(empty(tr('Brak sesji w tym widoku.')));
}
// A v0.1 server may own active PTYs. Preserve them on upgrade and use its
// authenticated incremental screen reader until the next normal server start.
const mirrors = new Map(),
  sending = new Set();
const approvalKey = (r, m) => r.id + '/' + m.id;
function legacyMirror(target) {
  const key = target.room + '/' + target.agent;
  if (mirrors.has(key)) return mirrors.get(key);
  let term,
    seq = -1,
    prompt = null,
    answered,
    request = null,
    disposed = false,
    live = false;
  async function fetchScreen() {
    const snapshot = await api('read', { ...target, after: seq });
    live = !disposed && running(snapshot);
    if (!live) return null;
    if (!term || snapshot.reset) {
      term?.dispose();
      term = new window.Terminal({
        cols: snapshot.cols,
        rows: snapshot.rows,
        allowProposedApi: true,
        scrollback: 0,
      });
    } else if (term.cols !== snapshot.cols || term.rows !== snapshot.rows)
      term.resize(snapshot.cols, snapshot.rows);
    if (snapshot.data) await new Promise((resolve) => term.write(snapshot.data, resolve));
    if (disposed) return null;
    seq = snapshot.seq;
    if (snapshot.data) mirror.usage = readUsage(term) ?? mirror.usage;
    const next = readDecision(term);
    if (!samePrompt(answered, next)) answered = null;
    if (!next || answered) return (prompt = null);
    if (!samePrompt(prompt, next) || prompt.focus !== next.focus)
      prompt = { ...next, id: crypto.randomUUID() };
    return prompt;
  }
  function read() {
    request ??= fetchScreen().finally(() => {
      request = null;
    });
    return request;
  }
  const mirror = {
    read,
    dispose() {
      disposed = true;
      term?.dispose();
    },
    async message(text) {
      if (await read()) throw Error(tr('Najpierw odpowiedz na pytanie agenta.'));
      if (disposed || !live || !term) throw Error(tr('Zmienił się stan agenta. Sprawdź terminal.'));
      const data =
        term.modes.bracketedPasteMode && !text.startsWith('/')
          ? '\x1b[200~' + text + '\x1b[201~'
          : text.replace(/\n+/g, ' ');
      return api('input', { ...target, data: data + '\r' });
    },
    async send(d, index) {
      const pre = await read();
      if (!pre || pre.id !== d.id) throw Error(tr('Pytanie wygasło lub już rozstrzygnięte.'));
      const checkpoint = 'answer/' + key;
      // Do not store prompt text. A second tab with the same cursor must not send twice.
      if (saved.getItem(checkpoint) === String(seq)) throw Error(tr('To pytanie ma już odpowiedź.'));
      await answerDecision(d, index, read, async (data, snapshot) => {
        if (disposed || !prompt || prompt.id !== snapshot.id) return false;
        const result = await api('input', { ...target, data });
        return result.ok;
      });
      saved.setItem(checkpoint, String(seq));
      answered = d;
      prompt = null;
    },
  };
  mirrors.set(key, mirror);
  return mirror;
}
async function inspectLive(list) {
  if (meta.decisionVersion) return;
  const keys = new Set();
  await Promise.all(
    list.flatMap((r) =>
      r.members.filter(running).map(async (m) => {
        const key = approvalKey(r, m);
        keys.add(key);
        try {
          const d = await legacyMirror({ room: r.id, agent: m.id }).read();
          const visible = mirrors.get(key)?.usage;
          m.usage =
            m.usage?.source === 'local'
              ? { ...m.usage, remaining: m.usage.remaining ?? visible?.remaining }
              : visible;
          m.state = d ? 'waiting' : 'running';
          m.reason = d?.question || '';
          m.decision = d;
        } catch {
          mirrors.get(key)?.dispose();
          mirrors.delete(key);
          // A transport failure is never a reason to synthesize permission buttons.
        }
      }),
    ),
  );
  for (const [key, mirror] of mirrors)
    if (!keys.has(key)) {
      mirror.dispose();
      mirrors.delete(key);
    }
}
function approveLabel(o) {
  const s = o.label;
  if (
    o.scope === 'once' &&
    /^(?:yes(?:,? proceed)?(?: \(y\))?|allow once|just once|zezwól raz|tak)$/i.test(s)
  )
    return tr('Zezwól raz');
  if (/^allow (?:for )?(?:this |the )?session$/i.test(s)) return tr('Na sesję');
  if (/^(?:always allow|allow always)$/i.test(s)) return tr('Zawsze');
  if (/^allow all$/i.test(s)) return tr('Zezwól na wszystko');
  if (/^yes$/i.test(s) && o.intent === 'persistent') return tr('Potwierdź szerszy dostęp');
  if (english) return o.label;
  if (/^yes$/i.test(s)) return tr('Tak');
  if (/^no$/i.test(s)) return tr('Nie');
  if (/^(?:deny|reject|no, and tell codex what to do differently \(esc\))$/i.test(s)) return tr('Odmów');
  return s;
}
async function respond(r, m, index) {
  const d = m.decision,
    key = approvalKey(r, m);
  if (sending.has(key)) return;
  const target = { room: r.id, agent: m.id };
  const cards = [...document.querySelectorAll('.decision-card')].filter((n) => n.dataset.prompt === d.id);
  const buttons = cards.flatMap((c) => Array.from(c.querySelectorAll('button:enabled')));
  sending.add(key);
  for (const b of buttons) b.disabled = true;
  let handled = false;
  try {
    const run = async () => {
      if (meta.decisionVersion) {
        const result = await api('decision', {
          ...target,
          generation: m.generation,
          id: d.id,
          choice: index,
        });
        if (!result.ok) throw Error(tr('Opcja jest niedostępna.'));
      } else {
        const mirror = mirrors.get(key);
        if (!mirror) throw Error(tr('Pytanie wygasło lub już rozstrzygnięte.'));
        await mirror.send(d, index);
      }
    };
    if (navigator.locks) await navigator.locks.request('clear-loch/' + key, run);
    else await run();
    handled = true;
    cards.forEach((c) => c.remove());
    toast(who(m.id) + ' · ' + tr('Wysłano odpowiedź') + ' · ' + approveLabel(d.options[index]));
  } catch (e) {
    toast(
      e instanceof RangeError
        ? tr(e.message)
        : e instanceof TypeError
          ? tr('Odpowiedź mogła już zostać wysłana. Sprawdź terminal.')
          : e.message,
    );
  } finally {
    sending.delete(key);
    if (!handled) for (const b of buttons) b.disabled = false;
    oldRooms = '';
    refreshRooms();
  }
}
function decisionCard({ r, m }) {
  const d = m.decision,
    card = el('article', 'card decision-card'),
    head = el('div', 'row'),
    agent = el('div', 'flex'),
    meta = el('div', 'decision-meta'),
    open = button('btn decision-open', () => openRoom(r.id, m.id), tr('Otwórz terminal'));
  card.dataset.prompt = d?.id || '';
  meta.append(
    el('strong', '', who(m.id) + ' · ' + projectFor(r)?.name),
    el('p', 'muted small truncate', r.title),
  );
  agent.append(avatar(m.id), meta);
  open.append(icon('square-terminal'), el('span', '', tr('Otwórz terminal')));
  head.append(agent, open);
  card.append(head, el('h3', '', d?.question || m.reason || tr('Agent prosi o decyzję')));
  if (d?.detail) {
    card.append(el('pre', 'command-preview', d.detail));
    if (/ctrl\s*\+\s*[a-z]\s+(?:to )?(?:view all|expand)|\d+ (?:more )?lines\]/i.test(d.detail)) {
      const note = el('p', 'flex caution small');
      note.append(icon('info'), tr('Program pokazuje skrót. Pełne polecenie sprawdzisz w terminalu.'));
      card.append(note);
    }
  }
  if (!d || d.kind === 'manual') {
    card.append(
      el('p', 'small muted', tr('Program nie pokazuje pełnego wyboru. Użyj klawiszy w terminalu.')),
    );
    return card;
  }
  const controls = el('div', 'decision-options');
  const extra = el('div', 'broad-access');
  extra.hidden = true;
  const permissions =
    d.options.some((o) => o.scope) &&
    d.options.every((o) => o.intent !== 'other') &&
    (d.kind === 'menu' || /allow|permission|approve|trust|zezw|pozw|zatwierdz/i.test(d.question));
  const choices = d.options.map((o, i) => ({ o, i }));
  const unavailable = tr('Agent nie oferuje tej zgody przy tym pytaniu.');
  if (permissions) {
    for (const [scope, name] of [
      ['once', 'Zezwól raz'],
      ['session', 'Na sesję'],
      ['rule', 'Zawsze'],
    ]) {
      if (!d.options.some((o) => o.scope === scope)) choices.push({ o: { scope, label: tr(name) }, i: -1 });
    }
    const rank = (o) => ({ once: 0, session: 1, rule: 2 })[o.scope] ?? 3;
    choices.sort((a, b) => rank(a.o) - rank(b.o));
    controls.classList.add('scopes');
  }
  for (const { o, i } of choices) {
    const symbol =
      { session: 'clock-3', rule: 'shield-check', once: 'check' }[o.scope] ||
      (o.intent === 'deny' ? 'x' : 'arrow-right');
    if (i === -1) {
      const missing = button('btn missing', null, o.label + ' · ' + unavailable);
      missing.disabled = true;
      missing.append(icon(symbol), el('span', '', o.label));
      controls.append(missing);
      continue;
    }
    const choose = button(
      'btn answer ' + o.intent,
      () => {
        if (o.intent !== 'persistent') return respond(r, m, i);
        const accept = button('btn persistent', () => respond(r, m, i)),
          cancel = button('btn', () => {
            extra.hidden = true;
            controls.hidden = false;
            choose.focus();
          });
        accept.append(icon('shield-check'), tr('Potwierdź szerszy dostęp'));
        cancel.append(tr('Anuluj'));
        const actions = el('div', 'decision-options');
        actions.append(cancel, accept);
        extra.replaceChildren(
          el('strong', '', o.label),
          el(
            'p',
            'small',
            o.scope === 'session'
              ? tr('Ta zgoda obowiązuje do końca sesji tego agenta.')
              : tr('Potwierdź dokładny zakres zgody pokazany powyżej.'),
          ),
          actions,
        );
        controls.hidden = true;
        extra.hidden = false;
        cancel.focus();
      },
      o.label,
    );
    choose.dataset.choice = i;
    choose.disabled = sending.has(approvalKey(r, m));
    choose.dataset.scope = o.scope || o.intent;
    const label = permissions ? approveLabel(o) : o.label;
    choose.setAttribute('aria-label', label);
    choose.append(icon(symbol), el('span', '', label));
    controls.append(choose);
  }
  if (choices.some((c) => c.i === -1))
    controls.append(
      el('small', 'muted missing-info', tr('Wyszarzone opcje są niedostępne w tym pytaniu agenta.')),
    );
  card.append(controls, extra);
  return card;
}
function renderDecisions(box, list) {
  // Keep the focused control and any expanded scope confirmation on unrelated updates.
  const signature = JSON.stringify(
    list.map(({ r, m }) => [r.id, m.id, m.decision?.id || m.reason, sending.has(approvalKey(r, m))]),
  );
  if (box.dataset.version === signature) return;
  box.dataset.version = signature;
  box.replaceChildren(...list.map(decisionCard));
  if (box.id === 'roomDecisions') box.hidden = !list.length;
  else if (!list.length) box.append(empty(tr('Nie wykryto pytań oczekujących na odpowiedź.')));
}
function pendingList() {
  renderDecisions($('waiting'), waiting());
}

function enabledNotifications() {
  return saved.notify === '1' && 'Notification' in window && Notification.permission === 'granted';
}
async function toggleNotifications() {
  try {
    if (enabledNotifications()) saved.notify = '0';
    else if ('Notification' in window && (await Notification.requestPermission()) === 'granted')
      saved.notify = '1';
    else toast(tr('Włącz powiadomienia dla tej strony w ustawieniach przeglądarki.'));
  } finally {
    notificationUI();
  }
}
function notificationUI() {
  $('notification').checked = enabledNotifications();
  $('notify').replaceChildren(
    icon('bell'),
    enabledNotifications() ? tr('Wycisz powiadomienia') : tr('Włącz powiadomienia'),
  );
}
$('notification').onchange = $('notify').onclick = toggleNotifications;
let polling = false,
  refreshAgain = false,
  roomTimer;
function refreshRooms() {
  if (polling) {
    refreshAgain = true;
    return;
  }
  clearTimeout(roomTimer);
  roomTimer = setTimeout(syncRooms, 40);
}
async function syncRooms() {
  if (polling) return;
  polling = true;
  try {
    const list = await api('rooms');
    await inspectLive(list);
    $('health').className = 'flex ok';
    $('health').lastElementChild.textContent = tr('Połączono lokalnie');
    if (page === 'room' && active) {
      for (const m of list.find((r) => r.id === active.id)?.members || []) updateUsage(m);
    }
    const hash = JSON.stringify(list, (k, v) => (k === 'usage' ? undefined : v));
    if (hash === oldRooms) return;
    oldRooms = hash;
    rooms = list;
    const pending = waiting(),
      n = pending.length,
      live = list.filter((r) => r.members.some(running)).length;
    $('decisions').classList.toggle('pending', !!n);
    $('decisions').lastElementChild.textContent = n;
    $('sessions').lastElementChild.textContent = list.length;
    $('badge').classList.toggle('pending', !!n);
    $('badge').lastElementChild.textContent = n ? tr('Do decyzji · ') + n : tr('Na żywo · ') + live;
    document.title = (n ? '(' + n + ') ' : '') + 'ClearLOCH';
    $('warn').hidden = !n;
    $('warn').textContent = n
      ? tr('Czeka na Ciebie ') +
        pending.map(({ m, r }) => who(m.id) + ' · ' + projectFor(r)?.name).join(', ') +
        '   →'
      : '';
    $('warn').onclick = () => go('inbox');
    const next = new Set();
    for (const { m, r } of pending) {
      const key = r.id + m.id + (m.decision?.id || m.reason || '');
      next.add(key);
      if (!previous.has(key) && enabledNotifications()) {
        try {
          const notice = new Notification('ClearLOCH · ' + who(m.id), {
            body: tr('Agent czeka na decyzję w projekcie ') + projectFor(r)?.name,
            tag: key,
          });
          notice.onclick = () => {
            window.focus();
            go('inbox');
            notice.close();
          };
        } catch {}
      }
    }
    previous = next;
    $('recentBox').hidden = !list.length;
    $('recent').replaceChildren(
      ...list.slice(0, 5).map((r) => {
        const b = button('nav', () => openRoom(r.id), r.title);
        b.append(el('span', 'dot ' + state(r)), el('span', 'truncate', r.title));
        return b;
      }),
    );
    if (page === 'history') historyList();
    if (page === 'inbox') pendingList();
    if (page === 'room' && active) {
      const info = rooms.find((r) => r.id === active.id);
      if (info) {
        const replaced = info.members.some(
          (m) =>
            m.generation &&
            m.generation !== active.members.find((a) => a.id === m.id)?.generation &&
            (m.id === member || member === 'multi'),
        );
        active.members = info.members;
        drawRecap({ ...active, ...info });
        if (replaced) tab(member);
        else drawLive();
      }
    }
  } catch {
    $('health').className = 'flex';
    $('health').lastElementChild.textContent = tr('Brak połączenia');
  } finally {
    polling = false;
    roomTimer = setTimeout(syncRooms, refreshAgain ? 45 : document.hidden ? 2500 : 850);
    refreshAgain = false;
  }
}

function drawLive() {
  drawControls();
  renderDecisions(
    $('roomDecisions'),
    waiting().filter(({ r }) => r.id === active.id),
  );
  drawFlow($('liveFlow'), active.members, true);
  $('tablist').replaceChildren();
  for (const m of active.members) {
    if (['external', 'archived'].includes(m.state)) continue;
    const b = button(
      'flex' + (member === m.id ? ' selected' : ''),
      () => tab(m.id),
      who(m.id) + ' · ' + status[m.state],
    );
    b.append(el('span', 'dot ' + m.state), who(m.id));
    $('tablist').append(b);
  }
  if (active.members.filter((m) => ['running', 'waiting', 'exited'].includes(m.state)).length > 1) {
    const split = button('flex' + (member === 'multi' ? ' selected' : ''), () => tab('multi'));
    split.id = 'split';
    split.append(icon('columns-2'), tr('Obok siebie'));
    $('tablist').append(split);
  }
  const b = button('flex' + (member === 'chat' ? ' selected' : ''), () => tab('chat'));
  b.append(icon('messages-square'), tr('Rozmowa'));
  $('tablist').append(b);
  if (!active.external) {
    const show = button('flex' + (member === 'visuals' ? ' selected' : ''), () => tab('visuals'));
    show.append(icon('gallery-horizontal'), tr('Podgląd'));
    $('tablist').append(show);
  }
}
const kindNames = {
  offer: tr('Aktualizacja'),
  ask: tr('Pytanie'),
  agree: tr('Ustalenie'),
  counter: tr('Propozycja'),
  block: tr('Blokada'),
  result: tr('Wynik'),
  ack: tr('Potwierdzenie'),
};
function drawRecap(record) {
  const box = $('recap'),
    last = record.last;
  $('roomMeta').textContent = [
    record.id,
    when(record),
    tr('Wiadomości') + ' · ' + record.messageCount + (record.more ? '+' : ''),
  ].join('   /   ');
  box.hidden = !(record.note || last) || record.members.some(running);
  if (box.hidden) return;
  const title = record.note
    ? tr('Podsumowanie sesji')
    : tr('Ostatni wpis') + ' · ' + who(last.agent) + ' · ' + (kindNames[last.kind] || last.kind);
  const head = el('div', 'flex small');
  head.append(icon('history'), title);
  if (last?.created) head.append(el('span', 'muted', tr('Ostatni wpis') + ' · ' + when(last)));
  box.replaceChildren(head, el('p', '', record.note || last.body + (last.body.length === 320 ? '…' : '')));
}
function showSettings(r) {
  const box = $('sessionSettings'),
    items = $('savedModels');
  box.open = false;
  box.hidden = r.external;
  items.replaceChildren();
  if (r.external) return;
  for (const s of r.team) {
    const info = r.clients?.find((x) => x.id === s.id),
      row = el('div', 'modelRow');
    const mode = provider(s.id)?.modes?.find((x) => x.id === s.mode)?.label || s.mode || tr('Standardowy');
    const level = s.effort || info?.effort;
    const details = [
      s.model || info?.model || tr('Domyślny z CLI'),
      tr(mode),
      level && tr('Moc rozumowania') + ' · ' + (efforts[level] || level),
      (s.verbosity || info?.verbosity) &&
        tr('Szczegółowość') + ' · ' + (efforts[s.verbosity || info?.verbosity] || s.verbosity),
      s.verbose && tr('Więcej szczegółów'),
      s.webSearch && tr('Internet') + ' · ' + s.webSearch,
      s.deniedTools?.length && tr('Wyłączone narzędzia') + ' · ' + s.deniedTools.join(', '),
      info?.version && info.cli + ' ' + info.version,
    ].filter(Boolean);
    const head = el('div', 'flex');
    head.append(avatar(s.id), el('b', '', who(s.id)), el('span', 'muted', s.role));
    row.append(head, el('p', '', details.join('  /  ')));
    if (s.instructions) row.append(el('p', 'muted', s.instructions));
    items.append(row);
  }
  const restore = button('btn', async () => {
    if (project.id !== r.project || busy || r !== active) return;
    if (r.team.some((s) => !provider(s.id)?.available))
      return toast(tr('Brakuje jednego z agentów tej sesji.'));
    if (!confirm(tr('Zapisać ten skład i ustawienia jako domyślne dla projektu?'))) return;
    const configured = r.team.map((s) => {
      const a = provider(s.id),
        snapshot = r.clients?.find((x) => x.id === s.id);
      return {
        ...s,
        model: s.model || snapshot?.model || '',
        effort: s.effort || snapshot?.effort || '',
        verbosity:
          s.verbosity || (a.verbosityLevels?.includes(snapshot?.verbosity) ? snapshot.verbosity : ''),
      };
    });
    const next = [
      ...configured,
      ...team
        .filter((s) => baseId(s.id) === s.id && !r.team.some((x) => x.id === s.id))
        .map((s) => ({ ...s, enabled: false })),
    ];
    if (await save(next, r.strategy)) toast(tr('Przywrócono ustawienia zespołu.'));
  });
  restore.append(icon('rotate-ccw'), tr('Przywróć ustawienia zespołu'));
  items.append(restore);
}
let roomRequest = 0;
async function openRoom(id, agent) {
  const request = ++roomRequest;
  const record = await api('room', { room: id });
  if (request !== roomRequest) return;
  if (!meta.decisionVersion) {
    const synced = rooms.find((r) => r.id === id);
    if (synced) record.members = synced.members;
    else
      for (const m of record.members)
        if (running(m)) {
          m.state = 'running';
          m.reason = '';
        }
  }
  if (record.project !== project?.id) choose(projectFor(record));
  go('room');
  active = record;
  history.replaceState(null, '', '#session/' + id);
  $('roomName').textContent = record.title;
  drawRecap(record);
  showSettings(record);
  $('sourceRoom').hidden = !record.parent;
  $('sourceRoom').textContent = tr('Poprzednia sesja') + ' ↗';
  $('sourceRoom').onclick = () => openRoom(record.parent);
  $('brief').hidden = !record.task && !record.files.length;
  $('brief').open = record.external;
  $('briefTitle').textContent =
    (record.task ? tr('Pierwotne zadanie') : tr('Załączniki')) +
    (record.files.length ? '  ·  ' + tr('Screeny') + ' ' + record.files.length : '');
  $('briefBody').textContent =
    record.task || tr('Brak zapisanego polecenia. Możesz kontynuować na podstawie rozmowy.');
  if (record.context) {
    const details = el('details');
    details.append(el('summary', '', tr('Kontekst poprzedniej sesji')), el('p', '', record.context));
    $('briefBody').append(details);
  }
  $('repeat').hidden = !record.task;
  $('repeat').disabled = $('resume').disabled = true;
  $('pictures').replaceChildren();
  pictures.forEach((p) => URL.revokeObjectURL(p.url));
  pictures = [];
  tab(
    agent ||
      record.members.find((m) => m.state === 'waiting')?.id ||
      (record.members.filter(running).length > 1 ? 'multi' : '') ||
      record.members.find(running)?.id ||
      record.members.find((m) => m.state === 'failed' || m.state === 'exited')?.id ||
      'chat',
  );
  for (const [index, name] of record.files.entries()) {
    try {
      const data = await api('picture', { room: id, index });
      if (active !== record) return;
      const file = new File([Uint8Array.from(atob(data.data), (x) => x.charCodeAt(0))], name, {
        type: 'image/' + (name.endsWith('.jpg') ? 'jpeg' : name.split('.').pop()),
      });
      const obj = { file, url: URL.createObjectURL(file) };
      pictures.push(obj);
      $('pictures').append(thumb(obj, index, false));
    } catch {
      if (active === record) toast(tr('Brakuje obrazu ') + name);
    }
  }
  if (active === record) $('repeat').disabled = $('resume').disabled = false;
}
function reuse(previous = null) {
  if (busy || active.project !== project?.id) return;
  if (
    pictures.length !== active.files.length &&
    !confirm(tr('Brakuje części załączników. Kontynuować z dostępnymi?'))
  )
    return;
  if (
    ($('task').value || files.length || source) &&
    !confirm(tr('Zastąpić bieżący szkic opisem i screenami tej sesji?'))
  )
    return;
  go('create');
  files.forEach((o) => URL.revokeObjectURL(o.url));
  files = [];
  requestId = '';
  setContext(previous);
  $('task').value = previous
    ? tr(
        'Kontynuuj pracę od ostatniego zapisanego etapu. Sprawdź najpierw aktualny stan projektu i otwarte sprawy.',
      )
    : active.task;
  attach(pictures.map((p) => p.file));
  $('task').focus({ preventScroll: true });
  if (previous) $('task').select();
}
$('repeat').onclick = () => reuse();
$('resume').onclick = async () => {
  const r = active;
  const context = await sessionContext(r);
  if (active === r && page === 'room') reuse(context);
};
async function sessionContext(r) {
  const rows = await api('messages', { room: r.id });
  const start = [
    r.title + ' · ' + r.id,
    r.task && tr('Pierwotne zadanie') + '\n' + r.task,
    r.note && tr('Podsumowanie sesji') + '\n' + r.note,
  ]
    .filter(Boolean)
    .join('\n\n');
  const transcript = [];
  let length = start.length + 120;
  for (const m of [...rows].reverse()) {
    const item = [when(m), who(m.agent), kindNames[m.kind] || m.kind].join(' · ') + '\n' + m.body;
    if (length + item.length > 24000) break;
    length += item.length + 2;
    transcript.unshift(item);
  }
  const inherited = r.context?.slice(0, Math.max(0, 24000 - length - 120));
  const text = [
    start,
    inherited && tr('Kontekst poprzedniej sesji') + '\n' + inherited,
    transcript.length &&
      tr('Ostatnie wiadomości') +
        ' · ' +
        transcript.length +
        (transcript.length < rows.length || r.more ? ' (' + tr('wybór') + ')' : ''),
    ...transcript,
  ]
    .filter(Boolean)
    .join('\n\n');
  return { room: r.id, text: text.slice(0, 24000), title: r.title };
}
$('zoom').onclick = () => {
  $('room').classList.toggle('big');
  window.scrollTo(0, 0);
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !terminal) $('room').classList.remove('big');
});
function closeTerminal() {
  terminal?.release();
  terminal = null;
  $('recoverSlot').replaceChildren();
  $('console').replaceChildren();
  $('multi').replaceChildren();
  $('multi').hidden = true;
}
function tab(id) {
  serial++;
  const current = serial;
  closeTerminal();
  const chosen = active.members.find((m) => m.id === id);
  $('visuals').hidden = id !== 'visuals';
  if (id === 'visuals') {
    member = id;
    drawLive();
    $('terminalPanel').hidden = $('feed').hidden = true;
    $('visuals').replaceChildren();
    pollImages(current);
    return;
  }
  if (id === 'multi') {
    member = id;
    drawLive();
    $('terminalPanel').hidden = $('feed').hidden = true;
    $('multi').hidden = false;
    const handles = new Map();
    for (const m of active.members.filter((m) => ['running', 'waiting', 'exited'].includes(m.state))) {
      const box = el('div', 'watch'),
        head = el('div', 'row'),
        screen = el('div', 'screen'),
        title = el('span', 'flex');
      const open = button('btn', () => tab(m.id));
      open.append(tr('Otwórz'), icon('maximize-2'));
      function reconnect() {
        handles.get(m.id)?.release();
        screen.replaceChildren();
        handles.set(m.id, connectTerminal(current, m.id, screen, title, recover));
      }
      const recover = recoveryButton(m.id, reconnect);
      head.append(avatar(m.id), title, recover, open);
      box.append(head, screen);
      $('multi').append(box);
      reconnect();
    }
    terminal = { release: () => handles.forEach((h) => h.release()) };
    return;
  }
  member = chosen && !['archived', 'external'].includes(chosen.state) ? id : 'chat';
  drawLive();
  $('terminalPanel').hidden = member === 'chat' || chosen?.state === 'failed';
  $('feed').hidden = !$('terminalPanel').hidden;
  if (member === 'chat') conversation(current);
  else if (chosen.state === 'failed') {
    $('feed').replaceChildren(
      empty(tr('Program się nie uruchomił. Sprawdź jego instalację w ustawieniach.')),
      recoveryButton(id, () => tab(id)),
    );
  } else {
    const recover = recoveryButton(id, () => tab(id));
    $('recoverSlot').append(recover);
    terminal = connectTerminal(current, id, $('console'), $('termTitle'), recover);
  }
}
async function conversation(current, prior = '', previousRows = [], atEnd = false) {
  if (serial !== current) return;
  try {
    const rows = await api('messages', { room: active.id });
    if (serial !== current) return;
    const version = JSON.stringify([rows, previousRows.length, atEnd]);
    if (prior !== version) {
      const combined = Array.from(new Map([...previousRows, ...rows].map((m) => [m.id, m])).values());
      $('feed').replaceChildren(
        ...combined.reverse().map((m) => {
          const item = el('article', Object.hasOwn(labels, baseId(m.agent)) ? baseId(m.agent) : ''),
            text = el('div');
          const head = el('div', 'flex msgHeader');
          if (Object.hasOwn(kindNames, m.kind)) head.dataset.kind = m.kind;
          head.append(
            el('b', '', Object.hasOwn(labels, baseId(m.agent)) ? who(m.agent) : m.agent),
            el('span', 'small muted', kindNames[m.kind] || m.kind),
          );
          if (m.created) head.append(el('time', 'muted small', when(m)));
          text.append(head, el('p', '', m.body));
          item.append(avatar(/^[a-z][a-z0-9_-]*$/.test(m.agent) ? m.agent : 'agent'), text);
          return item;
        }),
      );
      if (rows.length === 100 && !atEnd) {
        const more = button('btn', async () => {
          more.disabled = true;
          try {
            const older = await api('messages', { room: active.id, before: combined.at(-1).id });
            if (current !== serial) return;
            previousRows = [...older, ...combined.slice().reverse()];
            atEnd = older.length < 100;
            // Restart polling once, retaining the current page and earlier messages.
            conversation(++serial, '', previousRows, atEnd);
          } finally {
            more.disabled = false;
          }
        });
        more.append(icon('history'), tr('Wczytaj starsze wiadomości'));
        $('feed').append(more);
      }
      if (!rows.length) $('feed').append(empty(tr('Tu pojawią się wiadomości z kanału LOCH.')));
      prior = version;
    }
  } finally {
    if (current === serial) setTimeout(() => conversation(current, prior, previousRows, atEnd), 1700);
  }
}
async function pollImages(ticket, last = '') {
  if (ticket !== serial) return;
  try {
    const room = active.id;
    const list = await api('previews', { room });
    const stamp = JSON.stringify(list);
    if (last !== stamp) {
      const cards = await Promise.all(
        list.map(async ({ agent }) => {
          const item = await api('preview', { room, agent });
          const node = el('div', 'card'),
            title = el('div', 'flex'),
            img = new Image();
          title.append(avatar(agent), who(agent));
          img.alt = who(agent);
          img.src =
            'data:image/' +
            (item.name.endsWith('jpg') ? 'jpeg' : item.name.split('.').pop()) +
            ';base64,' +
            item.data;
          img.onclick = () => {
            const v = $('viewer');
            v.classList.remove('full');
            v.querySelector('img').src = img.src;
            $('fileName').textContent = item.name;
            v.showModal();
          };
          node.append(title, img);
          return node;
        }),
      );
      if (ticket !== serial) return;
      if (!list.length)
        cards.push(
          empty(
            english
              ? 'Waiting for the first image from an agent. This view refreshes automatically.'
              : 'Czekam na pierwszy obraz od agenta. Podgląd odświeża się automatycznie.',
          ),
        );
      $('visuals').replaceChildren(...cards);
      last = stamp;
    }
  } catch {
    if (ticket === serial)
      $('visuals').replaceChildren(
        empty(english ? 'Preview unavailable. Retrying…' : 'Podgląd niedostępny. Ponawiam…'),
      );
    last = '';
  }
  if (ticket === serial) setTimeout(() => pollImages(ticket, last), document.hidden ? 6000 : 1600);
}
const noteDrafts = new Map(),
  readings = new Map();
let controlsKey = '',
  noteImages = [],
  pickerRoom = '',
  usagePaused = false,
  usageMode = 'tokens',
  sendingNote = false;
const usageKinds = {
  total: tr('Łącznie'),
  reported: tr('Odczyt CLI'),
  output: tr('Odpowiedź'),
  turn: tr('Bieżąca tura'),
  context: tr('Kontekst'),
};
const tokenFormat = new Intl.NumberFormat(english ? 'en-US' : 'pl-PL');
function updateUsage(m) {
  const node = $('usageRows').querySelector('[data-usage="' + m.id + '"]');
  if (!node || node.dataset.generation !== (m.generation || '')) return;
  const cached = readings.get(m.id);
  if (m.usage)
    readings.set(
      m.id,
      cached?.source === 'local' && m.usage.source !== 'local'
        ? { ...cached, remaining: cached.remaining ?? m.usage.remaining }
        : m.usage,
    );
  if (usagePaused) return;
  const metric = readings.get(m.id),
    context = usageMode === 'context';
  const value = context ? metric?.remaining : metric?.tokens;
  const count = node.querySelector('output'),
    caption = node.querySelector('.metricName');
  const hasContext = context && Number.isFinite(metric?.contextUsed);
  const text = Number.isFinite(value)
    ? context
      ? (metric.estimated ? '≈ ' : '') + value + '%'
      : tokenFormat.format(value)
    : hasContext
      ? tokenFormat.format(metric.contextUsed)
      : '—';
  const note =
    text === '—'
      ? tr('Brak odczytu')
      : context
        ? Number.isFinite(value)
          ? tr('Pozostało')
          : tr('Ostatnie wejście')
        : usageKinds[metric.kind] || tr('Odczyt CLI');
  if (count.textContent !== text) count.textContent = text;
  if (caption.textContent !== note) caption.textContent = note;
  const bar = node.querySelector('progress'),
    summary = node.querySelector('.usageDetail');
  bar.hidden = !context || !Number.isFinite(value);
  if (!bar.hidden) bar.value = value;
  summary.hidden = !hasContext;
  const detail = hasContext
    ? tokenFormat.format(metric.contextUsed) +
      (metric.contextLimit ? ' / ' + tokenFormat.format(metric.contextLimit) : '') +
      ' ' +
      tr('tok. zajęte')
    : '';
  if (summary.textContent !== detail) summary.textContent = detail;
}
function redrawUsage() {
  $('usageHelp').textContent =
    usageMode === 'context'
      ? tr('Pozostały kontekst według ostatniego odczytu.')
      : tr('Odczyty z CLI i logów. Sumy mogą obejmować tokeny z pamięci podręcznej.');
  $('usageLive').setAttribute('aria-pressed', String(!usagePaused));
  $('usageLive').replaceChildren(
    icon(usagePaused ? 'play' : 'pause'),
    usagePaused ? tr('Wznów') : tr('Na żywo'),
  );
  $('showContext').setAttribute('aria-pressed', String(usageMode === 'context'));
  $('showTokens').setAttribute('aria-pressed', String(usageMode === 'tokens'));
  for (const m of active.members) updateUsage({ id: m.id, generation: m.generation });
}
$('usageLive').onclick = () => {
  usagePaused = !usagePaused;
  redrawUsage();
};
for (const mode of ['tokens', 'context'])
  $(mode === 'tokens' ? 'showTokens' : 'showContext').onclick = () => {
    usageMode = mode;
    usagePaused = false;
    redrawUsage();
  };
async function deliver(r, m, text) {
  const key = approvalKey(r, m);
  if (!text.trim() || text.length > 4000 || /[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(text))
    throw Error(tr('Sprawdź treść wiadomości.'));
  const run = async () => {
    const current = r.members.find((a) => a.id === m.id);
    if (page !== 'room' || active !== r || current.generation !== m.generation || !running(current))
      throw Error(tr('Zmienił się stan agenta. Sprawdź terminal.'));
    if (current.state === 'waiting') throw Error(tr('Najpierw odpowiedz na pytanie agenta.'));
    const target = { room: r.id, agent: m.id };
    const result = meta.messageVersion
      ? await api('message', { ...target, generation: m.generation, text })
      : await legacyMirror(target).message(text);
    if (!result.ok) throw Error(tr('Nie wysłano danych. Sprawdź połączenie z terminalem.'));
  };
  if (navigator.locks) await navigator.locks.request('clear-loch/' + key, run);
  else await run();
}
function recipients() {
  const id = $('noteTarget').value;
  return active?.members.filter((m) => running(m) && (id === 'all' || id === m.id)) || [];
}
function noteGallery() {
  function remove(item) {
    const index = noteImages.indexOf(item);
    if (sendingNote || index < 0) return;
    URL.revokeObjectURL(item.url);
    noteImages.splice(index, 1);
    noteGallery();
    $('noteText').oninput();
  }
  $('noteGallery').replaceChildren(...noteImages.map((item, i) => thumb(item, i, true, remove)));
}
function hasUpgradePanel() {
  return !meta.noteImages && location.origin === 'http://127.0.0.1:4801';
}
function attachNote(items) {
  if (
    !items.length ||
    sendingNote ||
    !active ||
    page !== 'room' ||
    $('notePanel').hidden ||
    document.querySelector('dialog[open]')
  )
    return;
  if (!meta.noteImages)
    return toast(
      hasUpgradePanel()
        ? tr('Wklej obraz w nowym panelu.')
        : tr('Ten serwer wymaga aktualizacji, żeby przyjmować obrazy.'),
    );
  const before = noteImages.length;
  addScreens(noteImages, items);
  if (noteImages.length === before) return;
  noteGallery();
  $('noteText').oninput();
  $('noteText').focus({ preventScroll: true });
}
$('noteAttach').onclick = () => {
  if (hasUpgradePanel()) {
    window.open('http://127.0.0.1:4802/#session/' + active.id, '_blank', 'noopener,noreferrer');
    return;
  }
  if (!meta.noteImages) return toast(tr('Ten serwer wymaga aktualizacji, żeby przyjmować obrazy.'));
  pickerRoom = active.id;
  $('noteFiles').click();
};
$('noteFiles').onchange = (e) => {
  if (!pickerRoom || pickerRoom === active?.id) attachNote(e.target.files);
  pickerRoom = e.target.value = '';
};
$('notePanel').onpaste = (e) => {
  if (!e.clipboardData?.files.length) return;
  e.preventDefault();
  attachNote(e.clipboardData.files);
};
$('notePanel').ondragover = (e) => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  e.stopPropagation();
  $('notePanel').classList.add('over');
};
$('notePanel').ondragleave = (e) => {
  if (!$('notePanel').contains(e.relatedTarget)) $('notePanel').classList.remove('over');
};
$('notePanel').ondrop = (e) => {
  $('notePanel').classList.remove('over');
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  e.stopPropagation();
  attachNote(e.dataTransfer.files);
};
function noteReady() {
  const targets = recipients();
  const blocked = targets.some((m) => m.state === 'waiting');
  const hasImages = noteImages.length > 0;
  const text = $('noteText').value.trim();
  const command = (hasImages || $('noteTarget').value === 'all') && text.startsWith('/');
  $('noteAttach').disabled =
    $('noteTarget').disabled =
    $('noteGallery').inert =
    $('noteText').readOnly =
      sendingNote;
  $('noteSend').disabled = sendingNote || !targets.length || blocked || command || (!text && !hasImages);
  $('noteHint').textContent = sendingNote
    ? tr('Wysyłanie…')
    : blocked
      ? tr('Najpierw odpowiedz na pytanie agenta.')
      : command
        ? hasImages
          ? tr('Obrazy wyślij w zwykłej wiadomości.')
          : tr('Polecenie wyślij do jednego agenta.')
        : $('noteTarget').value === 'all'
          ? tr('Odbiorcy') + ' · ' + targets.length
          : 'Ctrl + Enter';
}
$('noteText').oninput = () => {
  noteDrafts.set(active.id, { id: $('noteTarget').value, text: $('noteText').value, images: noteImages });
  noteReady();
};
$('noteTarget').onchange = $('noteText').oninput;
$('noteText').onkeydown = (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
    e.preventDefault();
    $('noteSend').click();
  }
};
async function noteMessage(room, text, pictures) {
  if (!pictures.length) return text.trim();
  // One upload for the whole team. A terminal may start waiting between upload and dispatch.
  const pending = pictures.filter((item) => !item.path);
  if (pending.length) {
    const images = await Promise.all(pending.map(encode));
    const { paths } = await api('note-images', { room: room.id, images });
    if (
      !Array.isArray(paths) ||
      paths.length !== pending.length ||
      paths.some((path) => typeof path !== 'string' || !path || /[\x00-\x1f\x7f-\x9f]/.test(path))
    )
      throw Error(tr('Nie udało się dodać obrazów. Spróbuj ponownie.'));
    pending.forEach((item, i) => {
      item.path = paths[i];
    });
  }
  const message = [
    text.trim(),
    tr('Obejrzyj załączone obrazy z plików lokalnych.'),
    ...pictures.map((item) => item.path),
  ]
    .filter(Boolean)
    .join('\n');
  if (message.length > 4000) throw Error(tr('Skróć wiadomość, żeby zmieścić ścieżki obrazów.'));
  return message;
}
$('noteSend').onclick = async () => {
  if (sendingNote || $('noteSend').disabled) return;
  const r = active,
    targets = recipients(),
    pictures = noteImages,
    draft = noteDrafts.get(r.id);
  const text = $('noteText').value;
  sendingNote = true;
  noteReady();
  try {
    const message = await noteMessage(r, text, pictures);
    const results = await Promise.allSettled(targets.map((m) => deliver(r, m, message)));
    const failed = targets.filter((m, i) => results[i].status === 'rejected');
    if (failed.length) {
      if (failed.length !== targets.length && draft && noteDrafts.get(r.id) === draft) {
        draft.id = failed[0].id;
        if (active === r) $('noteTarget').value = draft.id;
      }
      toast(tr('Sprawdź dostarczenie') + ' · ' + failed.map((m) => who(m.id)).join(', '));
      return;
    }
    if (noteDrafts.get(r.id) === draft) {
      noteDrafts.delete(r.id);
      for (const item of pictures) URL.revokeObjectURL(item.url);
      if (noteImages === pictures) {
        $('noteText').value = '';
        noteImages = [];
        noteGallery();
      }
    }
    toast(tr('Wysłano do terminala') + ' · ' + targets.map((m) => who(m.id)).join(', '));
  } catch (e) {
    toast(e.message || tr('Nie udało się dodać obrazów. Spróbuj ponownie.'));
  } finally {
    sendingNote = false;
    noteReady();
    refreshRooms();
  }
};
function accessPicker(m) {
  const dialog = $('liveAccess'),
    r = active,
    select = $('accessMode'),
    apply = $('accessApply');
  const config = r.team.find((s) => s.id === m.id);
  const restricted = r.strategy === 'review' || config?.mode === 'read-only';
  $('accessTitle').textContent = who(m.id) + ' · ' + tr('Zgody');
  $('accessRoom').textContent = projectFor(r)?.name + ' · ' + r.id;
  for (const opt of select.options) opt.disabled = restricted && opt.value !== 'picker';
  select.value = restricted ? 'picker' : 'auto_review';
  const commands = {
    picker: '/permissions',
    auto_review: '/permissions :workspace --approval-policy=on-request --reviewer=auto_review',
    user: '/permissions :workspace --approval-policy=on-request --reviewer=user',
  };
  select.onchange = () => {
    $('accessCommand').textContent = commands[select.value];
    $('accessInfo').textContent =
      select.value === 'picker'
        ? tr('Wybierz profil uprawnień bezpośrednio w terminalu Codexa.')
        : select.value === 'auto_review'
          ? tr(
              'Codex może zapisywać w projekcie. Dodatkowe prośby oceni osobny model. Może je odrzucić i zużyć dodatkowe tokeny.',
            )
          : tr('Codex może zapisywać w projekcie. Dodatkowe prośby będą trafiać do Ciebie.');
  };
  select.onchange();
  $('accessHint').textContent = tr(
    'Tylko ten Codex, do końca sesji. Sprawdź wynik w terminalu. Polityka organizacji może ograniczyć wybór.',
  );
  apply.disabled = false;
  apply.onclick = async () => {
    const command = commands[select.value];
    if (!command || (restricted && select.value !== 'picker')) return;
    apply.disabled = select.disabled = true;
    try {
      await deliver(r, m, command);
      dialog.close();
      if (active === r && page === 'room' && member !== m.id) tab(m.id);
      toast(who(m.id) + ' · ' + tr('Wysłano do terminala'));
    } finally {
      select.disabled = apply.disabled = false;
      refreshRooms();
    }
  };
  dialog.showModal();
}
function powerPicker(m, model) {
  const dialog = $('livePower'),
    r = active,
    cli = provider(m.id),
    id = baseId(m.id);
  const select = $('liveLevel');
  const prefix =
    id === 'codex' ? '/model --reasoning=' : id === 'claude' || cli?.cli === 'agy' ? '/effort ' : '';
  const levels = prefix ? (cli?.effortByModel?.[model] ?? cli?.efforts ?? []) : [];
  $('livePowerHeading').textContent = who(m.id) + ' · ' + tr('Moc agenta');
  $('powerModel').textContent = tr('Model przy starcie') + ' · ' + (model || tr('Domyślny z CLI'));
  select.replaceChildren(
    new Option(tr('Otwórz wybór w terminalu'), prefix === '/effort ' ? '/effort' : '/model'),
  );
  for (const level of levels) select.add(new Option(efforts[level] || level, prefix + level));
  select.onchange = () => {
    $('liveCommand').textContent = select.value;
  };
  select.onchange();
  const apply = $('liveApply');
  apply.disabled = false;
  apply.onclick = async () => {
    apply.disabled = true;
    try {
      await deliver(r, m, select.value);
      dialog.close();
      if (active === r && page === 'room' && member !== m.id && member !== 'multi') tab(m.id);
      toast(who(m.id) + ' · ' + tr('Wysłano do terminala'));
    } finally {
      apply.disabled = false;
      refreshRooms();
    }
  };
  dialog.showModal();
}
function drawControls() {
  const roster = active.members.filter((a) => !['external', 'archived'].includes(a.state));
  const agents = roster.filter(running);
  $('notePanel').hidden = !agents.length;
  $('usagePanel').hidden = !roster.length;
  const key = JSON.stringify([active.id, roster.map((m) => [m.id, m.generation, m.state])]);
  const draft = noteDrafts.get(active.id);
  if (controlsKey !== key) {
    const sameRoom = $('usageRows').dataset.room === active.id;
    if (!sameRoom) {
      readings.clear();
      usagePaused = false;
      $('noteText').value = draft?.text || '';
      noteImages = draft?.images || [];
      noteGallery();
      $('notePanel').classList.remove('over');
      if (hasUpgradePanel()) {
        $('noteAttach').querySelector('span').textContent = tr('Otwórz załączniki w nowym panelu');
        $('noteAttach').querySelector('kbd').hidden = true;
      }
    }
    controlsKey = key;
    const previous = draft?.id || (sameRoom ? $('noteTarget').value : '');
    const target = $('noteTarget');
    target.replaceChildren(...agents.map((a) => new Option(who(a.id), a.id)));
    if (agents.length > 1) target.add(new Option(tr('Wszyscy w LOCH'), 'all'), 0);
    if (agents.some((m) => m.id === previous) || (previous === 'all' && agents.length > 1))
      target.value = previous;
    else if (draft?.text || draft?.images?.length) {
      target.add(new Option(tr('Wybierz agenta'), ''), 0);
      target.value = '';
    } else if (agents.length) target.value = agents[0].id;
    $('usageRows').dataset.room = active.id;
    $('usageRows').replaceChildren(
      ...roster.map((m) => {
        const card = el('div', 'agentUsage ' + baseId(m.id)),
          head = el('div', 'flex'),
          value = el('div', 'row');
        const prior = $('usageRows').querySelector('[data-usage="' + m.id + '"]');
        if (prior?.dataset.generation !== (m.generation || '')) readings.delete(m.id);
        card.dataset.usage = m.id;
        card.dataset.generation = m.generation || '';
        const info = active.clients?.find((s) => s.id === m.id),
          config = active.team.find((s) => s.id === m.id);
        const model = info?.model || config?.model;
        const power = button('btn', () => powerPicker(m, model), tr('Moc agenta') + ' · ' + who(m.id));
        power.append(icon('sliders-horizontal'), tr('Moc'));
        power.disabled = m.state !== 'running';
        head.append(avatar(m.id), el('b', '', who(m.id)));
        if (baseId(m.id) === 'codex' && running(m)) {
          const access = button('btn manageAccess', () => accessPicker(m), tr('Zgody') + ' · ' + who(m.id));
          access.append(icon('shield-check'), tr('Zgody'));
          access.disabled = m.state === 'waiting';
          if (access.disabled) access.title = tr('Najpierw odpowiedz na pytanie agenta.');
          head.append(access);
        }
        head.append(power);
        value.append(el('output', '', '—'), el('span', 'metricName muted small', tr('Brak odczytu')));
        const bar = el('progress'),
          detail = el('div', 'usageDetail small muted');
        bar.max = 100;
        bar.hidden = detail.hidden = true;
        bar.setAttribute('aria-label', who(m.id) + ' · ' + tr('Pozostały kontekst'));
        card.append(head, value, bar, detail);
        return card;
      }),
    );
    redrawUsage();
    for (const m of roster) if (!readings.has(m.id)) updateUsage(m);
  }
  if (!draft?.text && !draft?.images?.length && draft?.id !== 'all' && agents.some((a) => a.id === member))
    $('noteTarget').value = member;
  noteReady();
}
// A legacy server cannot attach another PTY to a room. Prepare the replacement
// and its supporting data before stopping the selected member.
async function retrySeparate(r, m) {
  const config = r.team.find((s) => s.id === m.id);
  if (!config || !provider(m.id)?.available || !r.task)
    throw Error(tr('Nie udało się ponownie uruchomić agenta.'));
  const { room, text } = await sessionContext(r);
  const images = await Promise.all(
    r.files.map(async (_, index) => (await api('picture', { room: r.id, index })).data),
  );
  const task = tr(
    'Kontynuuj pracę od ostatniego zapisanego etapu. Sprawdź najpierw aktualny stan projektu i otwarte sprawy.',
  );
  const payload = {
    project: r.project,
    team: [{ ...config, enabled: true }],
    strategy: r.strategy,
    task,
    lang,
    images,
    context: { room, text: text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ' ') },
    requestId: crypto.randomUUID().replaceAll('-', ''),
  };
  const target = { room: r.id, agent: m.id, generation: m.generation };
  if (running(m)) {
    const now = await api('room', { room: r.id }).then((room) => room.members.find((a) => a.id === m.id));
    const check = meta.decisionVersion ? now.decision : await legacyMirror(target).read();
    if (check || now.state === 'exited' || active !== r)
      throw Error(tr('Zmienił się stan agenta. Sprawdź terminal.'));
    if (!(await api('stop', target)).ok)
      throw Error(tr('Agent nadal się zamyka. Spróbuj ponownie za chwilę.'));
    const deadline = Date.now() + 8500;
    while (true) {
      await new Promise((done) => setTimeout(done, 150));
      const state = await api('room', { room: r.id }).then((room) => room.members.find((a) => a.id === m.id));
      if (state.state === 'exited') break;
      if (Date.now() > deadline) throw Error(tr('Agent nadal się zamyka. Spróbuj ponownie za chwilę.'));
    }
  }
  const launched = await api('launch', payload);
  if (launched.members[0]?.state === 'failed') throw Error(tr('Nie udało się ponownie uruchomić agenta.'));
  return launched.id;
}
function recoveryButton(id, reconnect) {
  const buttonTitle = tr('Ponów') + ' · ' + who(id);
  const control = button(
    'btn recover',
    () => {
      const r = active,
        m = r.members.find((s) => s.id === id),
        dialog = $('recoverDialog');
      const confirm = $('recoverRestart'),
        error = $('recoveryError');
      const last = Number(control.dataset.last);
      $('recoverTitle').textContent = buttonTitle;
      $('recoverStatus').textContent =
        projectFor(r).name +
        ' · ' +
        status[m.state] +
        (last ? ' · ' + tr('Ostatnie dane terminala') + ' ' + new Date(last).toLocaleTimeString() : '');
      $('recoveryScope').textContent = meta.restartVersion
        ? tr(
            'Tylko ten agent wystartuje ponownie w tym samym pokoju. Dostanie zadanie, załączniki oraz dostęp do rozmowy zespołu.',
          )
        : tr(
            'Ten serwer uruchomi tylko wybranego agenta w osobnej sesji z zadaniem, załącznikami i ostatnimi wiadomościami. Reszta zespołu zostanie w obecnym pokoju.',
          );
      $('recoverReconnect').onclick = () => {
        dialog.close();
        if (active === r && control.isConnected) {
          reconnect();
          refreshRooms();
          toast(tr('Przywrócono widok terminala.'));
        }
      };
      confirm.disabled = m.state === 'waiting';
      error.hidden = !confirm.disabled;
      error.textContent = tr('Najpierw odpowiedz na pytanie agenta.');
      confirm.onclick = async () => {
        if (confirm.disabled) return;
        const key = approvalKey(r, m),
          tabId = member;
        const lock = 'clear-loch/' + key;
        const busyButtons = Array.from(dialog.querySelectorAll('button'));
        dialog.oncancel = (e) => e.preventDefault();
        busyButtons.forEach((b) => (b.disabled = true));
        error.hidden = true;
        $('recoverStatus').textContent = tr('Uruchamiam ponownie…');
        try {
          const run = async () => {
            const current = r.members.find((s) => s.id === id);
            if (
              active !== r ||
              page !== 'room' ||
              !control.isConnected ||
              current.generation !== m.generation ||
              current.state !== m.state
            )
              throw Error(tr('Zmienił się stan agenta. Sprawdź terminal.'));
            if (!meta.restartVersion) return retrySeparate(r, m);
            const result = await api('restart', { room: r.id, agent: id, generation: m.generation });
            if (!result.ok) throw Error(tr('Nie udało się ponownie uruchomić agenta.'));
            return r.id;
          };
          const next = navigator.locks ? await navigator.locks.request(lock, run) : await run();
          dialog.close();
          if (active === r && page === 'room') await openRoom(next, next === r.id ? tabId : id);
          toast(who(id) + ' · ' + tr('Uruchomiono ponownie'));
        } catch (e) {
          $('recoverStatus').textContent = buttonTitle;
          error.hidden = false;
          error.textContent = e instanceof TypeError ? tr('Sprawdź sesje przed kolejną próbą.') : e.message;
        } finally {
          busyButtons.forEach((b) => (b.disabled = false));
          confirm.disabled = true;
          dialog.oncancel = null;
          refreshRooms();
        }
      };
      dialog.showModal();
    },
    buttonTitle,
  );
  control.dataset.recover = id;
  control.append(icon('rotate-ccw'), el('span', '', tr('Ponów')));
  return control;
}
function connectTerminal(current, id, screen, titleEl, recover) {
  const split = screen !== $('console');
  const target = {
    room: active.id,
    agent: id,
    generation: active.members.find((m) => m.id === id)?.generation,
  };
  const t = new Terminal({
    fontSize: Number(saved.font || 14),
    fontFamily: 'Cascadia Mono, Consolas, monospace',
    scrollback: 4000,
    cursorBlink: true,
    allowProposedApi: false,
    allowTransparency: false,
    theme: { background: '#101014', foreground: '#e9e9ee', cursor: '#a296ff' },
  });
  const fit = new FitAddon.FitAddon();
  t.loadAddon(fit);
  t.open(screen);
  const config = active.team.find((s) => s.id === id);
  const client = active.clients?.find((s) => s.id === id);
  titleEl.textContent = tr('Łączenie…');
  if (!split) $('stop').disabled = true;
  let queue = Promise.resolve(),
    done = false,
    disposed = false,
    lastData = Date.now(),
    seq = 0,
    w = 0,
    h = 0;
  function enqueue(action, data) {
    queue = queue
      .then(() => {
        if (current === serial && !done && !disposed) return api(action, { ...target, ...data });
      })
      .catch(() => toast(tr('Nie wysłano danych. Sprawdź połączenie z terminalem.')));
  }
  function input(data) {
    if (!done && current === serial) enqueue('input', { data });
  }
  // Only the focused terminal receives keyboard input. Never echo device replies on replay.
  t.onData((data) => {
    if (t.textarea === document.activeElement && !/^\x1b\[(?:[?>]|[0-9]+;[0-9]+R|0n)/.test(data)) input(data);
  });
  function resize() {
    if (current !== serial || disposed) return;
    fit.fit();
    if (t.cols !== w || t.rows !== h) {
      w = t.cols;
      h = t.rows;
      if (w > 1 && h > 1) enqueue('resize', { cols: w, rows: h });
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(screen);
  resize();
  if (!split) t.focus();
  async function poll() {
    if (current !== serial || done || disposed) return;
    let delay = 220;
    try {
      const result = await api('read', { ...target, after: seq });
      if (current !== serial || disposed) return;
      if (result.usage) updateUsage({ id, generation: result.generation, usage: result.usage });
      if (target.generation && result.generation !== target.generation) {
        t.options.disableStdin = true;
        refreshRooms();
        return;
      }
      if (!meta.decisionVersion && running(result)) {
        const synced = active.members.find((m) => m.id === id);
        result.state = synced?.state === 'waiting' ? 'waiting' : 'running';
      }
      if (result.reset) t.reset();
      if (result.data) {
        t.write(result.data);
        lastData = Date.now();
      }
      const quiet = Math.floor((Date.now() - lastData) / 60000);
      recover.dataset.last = lastData;
      recover.classList.toggle('quiet', result.state === 'running' && quiet >= 2);
      recover.title =
        quiet >= 2 && result.state === 'running'
          ? tr('Brak nowego tekstu od ') + quiet + ' min'
          : tr('Ponów') + ' · ' + who(id);
      seq = result.seq;
      done = result.state === 'exited';
      if (!split) $('stop').disabled = done;
      t.options.disableStdin = done;
      const title = [
        who(id),
        !split && (config.model || client?.model),
        !split && efforts[config.effort || client?.effort],
        done ? tr('Koniec · kod ') + result.exitCode : status[result.state],
      ]
        .filter(Boolean)
        .join(' · ');
      if (titleEl.textContent !== title) titleEl.replaceChildren(el('span', 'dot ' + result.state), title);
      if (done) active.members.find((m) => m.id === id).state = 'exited';
      delay = result.data ? 80 : 260;
    } catch (e) {
      if (current === serial && !disposed) titleEl.textContent = tr('Sprawdź połączenie z terminalem.');
      delay = 2200;
    }
    if (current === serial && !done && !disposed) setTimeout(poll, document.hidden ? 1200 : delay);
  }
  poll();
  return {
    input,
    focus: () => t.focus(),
    release: () => {
      disposed = true;
      observer.disconnect();
      t.dispose();
    },
  };
}
for (const btn of document.querySelectorAll('[data-key]'))
  btn.onclick = () => {
    terminal?.focus();
    terminal?.input({ up: '\x1b[A', down: '\x1b[B', esc: '\x1b', enter: '\r' }[btn.dataset.key]);
  };
$('stop').onclick = () => {
  $('ending').textContent =
    tr('Zatrzymasz pracę ') + who(member) + tr('. Pozostali agenci mogą pracować dalej.');
  $('confirmStop').showModal();
};
$('kill').onclick = async () => {
  await api('stop', {
    room: active.id,
    agent: member,
    generation: active.members.find((m) => m.id === member)?.generation,
  });
  $('confirmStop').close();
};
function prefs() {
  $('detected').replaceChildren(
    ...meta.providers.map((a) => {
      const row = el('div', 'row'),
        info = el('div', 'flex'),
        text = el('div');
      text.append(
        el('b', '', a.name),
        el('p', 'small muted', a.available ? a.cli + ' · ' + a.version : tr('Niewykryty')),
      );
      info.append(avatar(a.id), text);
      const cfg = button('btn', () => configure(a.id));
      cfg.textContent = tr('Konfiguruj');
      cfg.disabled = !project;
      row.append(info, a.available ? cfg : install(a));
      return row;
    }),
  );
  notificationUI();
}
$('refresh').onclick = async () => {
  $('refresh').disabled = true;
  try {
    meta = await api('detect');
    const p = meta.projects.find((x) => x.id === project?.id);
    if (p) choose(p);
    go('prefs');
  } finally {
    $('refresh').disabled = false;
  }
};
$('font').value = saved.font || '14';
$('font').onchange = () => (saved.font = $('font').value);
$('motion').checked = saved.motion
  ? saved.motion === '1'
  : !matchMedia('(prefers-reduced-motion: reduce)').matches;
$('motion').onchange = () => {
  saved.motion = $('motion').checked ? '1' : '0';
  document.body.classList.toggle('still', !$('motion').checked);
};
$('motion').onchange();
$('lang').value = lang;
$('lang').onchange = () => {
  if (
    (source ||
      files.length ||
      $('task').value ||
      Array.from(noteDrafts.values()).some((d) => d.images?.length || d.text) ||
      Array.from(drafts.values()).some((d) => d.files.length || d.text || d.source)) &&
    !confirm(
      english
        ? 'Changing the language discards unsent drafts. Continue?'
        : 'Zmiana języka usunie niewysłane szkice. Kontynuować?',
    )
  ) {
    $('lang').value = lang;
    return;
  }
  saved.lang = $('lang').value;
  location.reload();
};
function routeTo(route) {
  if (route === '#import') {
    addProject();
    return;
  }
  if (route === '#approvals') {
    go('inbox');
    return;
  }
  if (route === '#sessions') {
    go('history');
    return;
  }
  if (/^#session\/[a-f0-9]{8}$/.test(route)) return openRoom(route.slice(9));
  const target = /^#agent\/(codex|claude|gemini|copilot)([2-8]?)$/.exec(route);
  if (target && project && provider(target[1])?.available) {
    go('create');
    configure(target[1] + target[2]);
  }
}
async function start() {
  const route = location.hash;
  meta = await api('init');
  notificationUI();
  choose(meta.projects.find((p) => p.id === saved.project) || meta.projects[0]);
  syncRooms();
  await routeTo(route);
}
window.addEventListener('hashchange', () => {
  if (!meta) return;
  document.querySelector('dialog[open]')?.close();
  routeTo(location.hash);
});
start().catch((e) => {
  toast(e.message);
  $('health').lastElementChild.textContent = tr('Uruchom LOCH ponownie');
});
