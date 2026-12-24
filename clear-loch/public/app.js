'use strict';
import {
  readDecision,
  answerDecision,
  samePrompt,
  readUsage,
  sampleActivity,
  agentHint,
  workStatus,
  compareUsage,
  recommendLead,
  promptDraft,
  awaitEcho,
  queueState,
  noteRoute,
} from './flow.js';
import { Connect } from './connect.js';
import { Crew } from './crew.js';
import { Voice } from './voice.js';
import { GraphEditor, GraphView, graphReason, graphWaits } from './graph.js';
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
  friends: english ? 'Friends' : 'Znajomi',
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
  auto: english ? 'Auto max' : 'Auto maks.',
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
const hints = {
  review: tr('Do oceny'),
  question: tr('Pytanie'),
  blocked: tr('Blokada'),
  quota: tr('Limit wyczerpany'),
  quiet: tr('Bez zmian'),
  working: tr('Pracuje'),
  done: tr('Praca zakończona'),
  local: tr('Gotowe lokalnie'),
  draft: tr('Szkic'),
  offline: tr('Brak połączenia'),
};
const quietMinutes = $('quietMinutes');
quietMinutes.value = ['0', '1', '3', '5', '10'].includes(saved.quietMinutes) ? saved.quietMinutes : '3';
quietMinutes.onchange = () => (saved.quietMinutes = quietMinutes.value);
const hintFor = (m) => agentHint(m, Number(quietMinutes.value));
let connected = false;
// crypto.randomUUID needs HTTPS or localhost. A paired phone uses plain HTTP on the home network.
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
function displayStatus(m, state = m.state, room = active) {
  if (!connected && running(m)) return 'offline';
  if (state !== m.state) return state;
  const source =
    room === active &&
    page === 'room' &&
    room?.last?.created &&
    notesFor(room).some(
      (n) => n.created > room.last.created && n.targets.some((t) => t.id === m.id && t.state === 'sent'),
    )
      ? null
      : room;
  return workStatus(m, source, Date.now(), Number(quietMinutes.value));
}
const workers = (r) => r.members.filter((m) => displayStatus(m, m.state, r) === 'working');
const inProject = (r) => r.project === project?.id;
const state = (r) => {
  const states = r.members.map((m) => displayStatus(m, m.state, r));
  return [
    'waiting',
    'question',
    'review',
    'working',
    'local',
    'draft',
    'blocked',
    'quota',
    'offline',
    'quiet',
    'running',
    'failed',
    'done',
    'external',
    'exited',
    'archived',
  ].find((s) => states.includes(s));
};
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
  if (!result.ok) {
    const error = Error(tr(reply.error || tr('Sprawdź połączenie z LOCH.')));
    error.rejected = result.status === 400;
    throw error;
  }
  return reply;
}
function go(next) {
  $('pulseDialog').close();
  roomRequest++;
  if (next !== 'room')
    history.replaceState(
      null,
      '',
      next === 'history' ? '#sessions' : next === 'inbox' ? '#approvals' : next === 'friends' ? '#friends' : location.pathname,
    );
  serial++;
  closeTerminal();
  page = next;
  if (next !== 'room') setTimeout(() => voice.draw());
  for (const key of Object.keys(titles)) $(key).hidden = key !== page;
  for (const [id, key] of Object.entries({
    new: 'create',
    sessions: 'history',
    decisions: 'inbox',
    preferences: 'prefs',
    people: 'friends',
  }))
    $(id).classList.toggle('active', key === next);
  for (const b of $('dock').children)
    b.classList.toggle('active', b.dataset.go === (next === 'room' ? 'history' : next));
  $('room').classList.remove('big');
  menu(false);
  if (next === 'history') historyList();
  if (next === 'inbox') pendingList();
  if (next === 'prefs') prefs();
  if (next === 'friends') connect.friends();
  if (next !== 'room') drawProjectSessions();
  window.scrollTo(0, 0);
}
function menu(show) {
  $('rail').classList.toggle('open', show);
  $('scrim').hidden = !show;
}
$('menu').onclick = () => menu(true);
$('scrim').onclick = () => menu(false);
for (const b of $('dock').children) {
  const source = { create: 'new', history: 'sessions', inbox: 'decisions', friends: 'people' }[b.dataset.go];
  b.onclick = () => $(source).click();
}
function projectHistory(filter = 'project') {
  $('filter').value = filter;
  $('searchHistory').value = '';
  go('history');
}
$('sessions').onclick = () => projectHistory();
$('projectLive').onclick = () => projectHistory('working');
$('new').onclick = () => (project ? go('create') : addProject());
$('decisions').onclick = () => go('inbox');
$('allDecisions').onchange = () => {
  saved.allDecisions = $('allDecisions').checked ? '1' : '0';
  refreshRooms();
  pendingList();
};
$('allDecisions').checked = saved.allDecisions === '1';
$('preferences').onclick = () => go('prefs');
$('people').onclick = () => go('friends');
$('badge').onclick = () => {
  if ($('decisions').classList.contains('pending')) go('inbox');
  else projectHistory(rooms.some((r) => inProject(r) && workers(r).length) ? 'working' : 'project');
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
      b.dataset.project = p.id;
      const count = el('span', 'projectCount flex');
      count.hidden = true;
      b.append(count);
      if (p.id === project?.id) b.append(icon('check'));
      return b;
    }),
  );
  $('projectInfo').textContent = project?.name || tr('Dodaj projekt');
  $('branch').replaceChildren();
  $('branch').hidden = !project?.branch;
  if (project?.branch) $('branch').append(icon('git-branch'), el('span', 'truncate', project.branch));
  $('studio').hidden = !project?.vfx;
  projectSignature = '';
}
let projectSignature = '',
  previewSignature = '';
function drawProjectPreview() {
  if (!project || !team) return;
  const ids = new Set(
    rooms
      .filter(inProject)
      .flatMap(workers)
      .map((m) => m.id),
  );
  const selected = team
    .filter((s) => s.enabled)
    .map((s) => ({ id: s.id, role: s.role, state: ids.has(s.id) ? 'working' : null }));
  const key = JSON.stringify([project.id, selected]);
  if (key === previewSignature) return;
  previewSignature = key;
  preview.draw(selected, { empty: tr('Włącz agenta w zespole.') });
}
function drawProjectSessions() {
  const local = rooms.filter(inProject);
  const live = local.filter((r) => workers(r).length);
  // A spinner redraw or a new message must not move links under the pointer.
  const recent = local
    .sort((a, b) => b.created - a.created)
    .filter((r, i) => i < 5 || r.members.some(running));
  const current = page === 'room' ? active?.id : null;
  const counts = new Map();
  for (const r of rooms) if (workers(r).length) counts.set(r.project, (counts.get(r.project) || 0) + 1);
  const signature = JSON.stringify([
    project?.id,
    current,
    local.length,
    [...counts],
    $('badge').classList.contains('pending'),
    recent.map((r) => [r.id, r.title, state(r), workers(r).map((m) => m.id)]),
  ]);
  if (signature === projectSignature) return;
  projectSignature = signature;
  for (const b of $('projects').children) {
    const n = counts.get(b.dataset.project) || 0;
    const counter = b.querySelector('.projectCount');
    counter.hidden = false;
    counter.style.visibility = n ? 'visible' : 'hidden';
    counter.replaceChildren(icon('activity'), String(n));
    const label = tr('Aktywne sesje') + ' · ' + n;
    counter.title = label;
    b.setAttribute('aria-label', b.querySelector('.truncate').textContent + (n ? ' · ' + label : ''));
  }
  $('sessions').lastElementChild.textContent = local.length;
  const badge = $('badge');
  badge.classList.toggle('idle', !live.length);
  if (!badge.classList.contains('pending'))
    badge.lastElementChild.textContent = live.length
      ? tr('W pracy') + ' · ' + live.length
      : tr('Brak aktywności');
  const jump = $('projectLive');
  jump.hidden = !local.length;
  jump.disabled = !live.length;
  jump.replaceChildren(icon('activity'), tr('Aktywne sesje') + ' · ' + live.length, icon('arrow-right'));
  $('recentBox').hidden = !local.length;
  const rows = document.createDocumentFragment();
  if (recent.length) {
    rows.append(el('div', 'eyebrow', tr('Ostatnie sesje')));
    for (const r of recent) {
      const names = workers(r)
        .map((m) => who(m.id))
        .join(' · ');
      const kind = names ? 'working' : state(r);
      const note = names || hints[kind] || status[kind];
      const b = button('nav sessionLink', () => openRoom(r.id), r.title + ' · ' + note);
      if (r.id === current) b.setAttribute('aria-current', 'page');
      const body = el('span', 'sessionLabel');
      body.append(el('span', 'truncate', r.title));
      body.append(el('span', 'sessionAgents truncate', note));
      b.append(el('span', 'dot ' + kind), body);
      rows.append(b);
    }
  }
  $('recent').replaceChildren(rows);
  drawProjectPreview();
}
function choose(p) {
  if (busy) return;
  if (project) drafts.set(project.id, { text: $('task').value, files, requestId, source });
  project = p;
  $('filter').value = 'project';
  $('searchHistory').value = '';
  if (!p) {
    drawProjects();
    go('prefs');
    return addProject();
  }
  saved.project = p.id;
  oldRooms = '';
  refreshRooms();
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
  if (meta.device) return toast(tr('Projekt dodasz tylko na komputerze.'));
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
// The home folder as a project: agents start there instead of in one repository.
$('wholeComputer').onclick = async () => {
  const data = await api('import', { computer: true, name: english ? 'Whole computer' : 'Cały komputer' });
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

const preview = new Crew($('preview'), {
  avatar,
  who,
  pick: (id) => configure(id),
  label: (m) => m.role || '',
});
const liveCrew = new Crew($('liveFlow'), {
  avatar,
  who,
  pick: (id) => tab(id),
  label(m) {
    const stage = active?.graph?.stages.find((s) => s.agent === m.id && s.state === 'running');
    if (m.state === 'turn') return tr('Czeka na swoją kolej');
    return stage?.title || hints[m.state] || status[m.state] || '';
  },
});
function drawCrew() {
  // A stage that runs is work, even before the terminal shows its first line.
  const state = (m) => {
    const shown = displayStatus(m),
      graph = active.graph;
    if (graph?.stages.some((s) => s.agent === m.id && s.state === 'running')) return ['running', 'quiet'].includes(shown) ? 'working' : shown;
    // Between stages a terminal is closed, but the agent is still part of the running team.
    if (shown === 'exited' && graph?.status === 'running') return 'turn';
    return shown === 'exited' && graph?.status === 'done' ? 'done' : shown;
  };
  liveCrew.draw(active.members.map((m) => ({ ...m, state: state(m) })), { last: active.last });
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
        meta.accounts?.find((x) => x.id === s.account)?.name,
        s.access && (english ? 'Whole computer' : 'Cały komputer'),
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
  // One switch for the whole team: every agent at its maximum, small graph stages lower.
  const able = selected.filter((s) => provider(s.id).auto),
    automatic = able.length > 0 && able.every((s) => s.effort === 'auto');
  $('autoPower').hidden = !able.length;
  $('autoPower').setAttribute('aria-pressed', String(automatic));
  $('autoPower').textContent = english ? 'Auto max' : 'Auto maks.';
  $('autoPower').title = english
    ? 'Run at the highest effort. Small graph stages step down on their own. Uses your quota faster.'
    : 'Praca na najwyższej mocy. Drobne etapy grafu same schodzą niżej. Szybciej zużywa limit konta.';
  $('autoPower').onclick = () =>
    save(
      team.map((s) => (able.includes(s) ? { ...s, effort: automatic ? '' : 'auto' } : s)),
      project.strategy,
    );
  $('picked').textContent = selected.length + (english ? ' of ' : ' z ') + '8';
  $('duplicate').disabled = team.length >= meta.providers.length + 7 || selected.length >= 8;
  drawProjectPreview();
  const notes = {
    team: tr('Koordynator dzieli pracę, a pozostali sprawdzają rozwiązanie.'),
    parallel: tr('Agenci dzielą zadanie i pracują równolegle nad osobnymi plikami.'),
    review: tr('Zespół porównuje propozycje i opisuje ryzyka. Bez zmian w projekcie.'),
    graph: tr('Etapy ruszają same, gdy mają wyniki poprzednich. Nieudany test wraca do wskazanego etapu.'),
  };
  $('strategyNote').textContent =
    selected.length === 1 && project.strategy === 'team'
      ? tr('Agent pracuje samodzielnie i publikuje wynik w kanale LOCH.')
      : notes[project.strategy];
  drawGraphEditor();
  update();
}
const graphEditor = new GraphEditor($('graphEditor'), {
  who,
  changed() {
    requestId = '';
    update();
  },
});
const graphView = new GraphView($('graphView'), { api, who, toast, openAgent: (id) => tab(id) });
const projectChecks = new Map();
function drawGraphEditor() {
  const show = project.strategy === 'graph';
  $('graphEditor').hidden = !show;
  if (!show) return;
  const id = project.id;
  const open = () => {
    if (project.id !== id || project.strategy !== 'graph') return;
    graphEditor.open(id, team.filter((a) => a.enabled).map((a) => a.id), projectChecks.get(id) || []);
    update();
  };
  if (projectChecks.has(id)) return open();
  // Without a suggestion the user types the command.
  api('checks', { project: id })
    .then(({ checks }) => projectChecks.set(id, checks), () => projectChecks.set(id, []))
    .then(open);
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
    ? 'Up to 8 agents per task. Each instance has its own model, role and terminal. Assign a separate account to an instance to use its own limit.'
    : 'Do 8 agentów w zadaniu. Każdy ma osobny model, rolę i terminal. Przypisz instancji osobne konto, aby korzystała z własnego limitu.';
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
  const readSettings = window.LochModels.configure(a, s, project.strategy, efforts, colors[a.id], meta.accounts, meta.folders);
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
const specialties = {
  code: tr('Kod i integracja'),
  visual: tr('Referencje i obrazy'),
  review: tr('Analiza i weryfikacja'),
  available: tr('Dostępny agent'),
};
function chooseLead() {
  const field = $('leadSelect');
  const selected = team.filter((a) => a.enabled);
  $('leadPicker').hidden = project.strategy !== 'team' || selected.length < 2;
  if ($('leadPicker').hidden) {
    field.replaceChildren();
    delete field.dataset.key;
    return;
  }
  const key = JSON.stringify([project.id, selected.map((m) => m.id)]);
  if (field.dataset.key !== key) {
    const previous = leadDrafts.get(project.id);
    field.replaceChildren(...selected.map((m) => new Option(who(m.id), m.id)));
    if (selected.some((m) => m.id === previous)) field.value = previous;
    field.dataset.key = key;
  }
  field.disabled = busy;
  const tip = recommendLead(
    $('task').value,
    selected.map(({ id }) => ({ id, state: 'running' })),
    team,
  );
  const use = $('useLead');
  use.hidden = busy || !tip.id || tip.reason === 'available' || field.value === tip.id;
  if (!use.hidden) {
    use.textContent = tr('Proponuję') + ' · ' + who(tip.id) + ' · ' + specialties[tip.reason];
    use.onclick = () => {
      field.value = tip.id;
      field.onchange();
    };
  }
}
const leadDrafts = new Map();
$('leadSelect').onchange = () => {
  leadDrafts.set(project.id, $('leadSelect').value);
  requestId = '';
  chooseLead();
};
function launchOrder() {
  const lead = $('leadPicker').hidden ? '' : $('leadSelect').value;
  return lead ? [...team.filter((a) => a.id === lead), ...team.filter((a) => a.id !== lead)] : team;
}
function update() {
  chooseLead();
  $('length').textContent = $('task').value.length + ' / 5000';
  $('count').textContent = files.length + ' / 8';
  const n = team.filter((a) => a.enabled).length;
  $('launch').disabled =
    busy ||
    !$('task').value.trim() ||
    !n ||
    !project.exists ||
    $('agents').inert ||
    (project.strategy === 'graph' && !!graphEditor.problem()) ||
    !!(source && !source.text.trim());
  $('launch').querySelector('span').textContent = busy
    ? tr('Otwieram sesje…')
    : project.strategy === 'graph'
    ? tr('Uruchom graf')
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
function viewImage(src, name) {
  const v = $('viewer');
  v.classList.remove('full');
  v.querySelector('img').src = src;
  $('fileName').textContent = name;
  v.showModal();
}
function thumb(item, index, editable, onRemove) {
  const wrap = el('div', 'thumb'),
    open = button('', () => viewImage(item.url, item.file.name), tr('Powiększ screen ') + (index + 1));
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
    requestId ||= randomId();
    const result = await api('launch', {
      project: project.id,
      team: launchOrder(),
      strategy: project.strategy,
      ...(project.strategy === 'graph' && { graph: graphEditor.value() }),
      task: $('task').value,
      context: source ? { room: source.room, text: source.text } : undefined,
      requestId,
      lang,
      images: await Promise.all(files.map(encode)),
    });
    $('task').value = '';
    leadDrafts.delete(project.id);
    delete $('leadSelect').dataset.key;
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
function visibleRooms(list) {
  return $('allDecisions').checked || !project ? list : list.filter(inProject);
}
function waiting(list = visibleRooms(rooms)) {
  return list.flatMap((r) => r.members.filter((m) => m.state === 'waiting').map((m) => ({ r, m })));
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
        (filter === 'project' && inProject(r)) ||
        (filter === 'working' && inProject(r) && workers(r).length) ||
        (filter === 'old' && r.external) ||
        (filter === 'running' && inProject(r) && r.members.some(running))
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
      const working = workers(r);
      const kind = working.length ? 'working' : state(r);
      const badge = el('span', 'flex small ' + kind);
      badge.append(el('span', 'dot ' + kind), working.length ? tr('W pracy') : hints[kind] || status[kind]);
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
      if (working.length) text.append(el('p', 'workingNames', working.map((m) => who(m.id)).join(' · ')));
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
    const next = readDecision(term);
    if (snapshot.data || !mirror.sample) {
      mirror.usage = readUsage(term) ?? mirror.usage;
      mirror.sample = sampleActivity(term, mirror.sample, next);
    }
    if (!samePrompt(answered, next)) answered = null;
    if (!next || answered) return (prompt = null);
    if (!samePrompt(prompt, next) || prompt.focus !== next.focus)
      prompt = { ...next, id: randomId() };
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
    async message(text, queued = false) {
      if (await read()) throw Error(tr('Najpierw odpowiedz na pytanie agenta.'));
      if (disposed || !live || !term || readDecision(term))
        throw Error(tr('Zmienił się stan agenta. Sprawdź terminal.'));
      const before = promptDraft(term);
      if (queued && queueState({ state: 'running', activity: mirror.sample?.activity }) !== 'ready')
        return { ok: false };
      if (before) throw Error(tr('W terminalu jest już szkic. Sprawdź go przed wysłaniem.'));
      const epoch = mirror.inputEpoch;
      const data =
        term.modes.bracketedPasteMode && !text.startsWith('/')
          ? '\x1b[200~' + text + '\x1b[201~'
          : text.replace(/\n+/g, ' ');
      // Some TUIs treat Enter in the paste burst as an extra line. Wait for
      // the echo, then recheck the prompt. Never try a second Enter.
      const paste = await api('input', { ...target, data });
      if (!paste.ok) return paste;
      const ok = await awaitEcho(text, before !== null, async () => {
        if (await read() || disposed || !live || !term || readDecision(term) ||
            epoch !== mirror.inputEpoch || active?.id !== target.room || page !== 'room') return null;
        return { draft: promptDraft(term) };
      }, async () => (await api('input', { ...target, data: '\r' })).ok);
      return { ok };
    },
    inputEpoch: 0,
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
          m.activity = d ? null : mirrors.get(key)?.sample?.activity;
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
  if (permissions) {
    const rank = (o) => ({ once: 0, session: 1, rule: 2 })[o.scope] ?? 3;
    choices.sort((a, b) => rank(a.o) - rank(b.o));
    controls.classList.add('scopes');
  }
  for (const { o, i } of choices) {
    const symbol =
      { session: 'clock-3', rule: 'shield-check', once: 'check' }[o.scope] ||
      (o.intent === 'deny' ? 'x' : 'arrow-right');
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
  card.append(controls, extra);
  return card;
}
function renderDecisions(box, list) {
  // Preserve order, keyboard focus and the confirmation for every unchanged request.
  // The actual answer is always bound to the exact live prompt id + generation.
  const pending = new Map(list.map((row) => [approvalKey(row.r, row.m), row]));
  for (const card of [...box.children]) {
    const row = pending.get(card.dataset.key);
    if (!row) {
      if (list.length || card.dataset.key) card.remove();
      continue;
    }
    if (
      card.dataset.prompt !== (row.m.decision?.id || '') ||
      card.dataset.generation !== String(row.m.generation) ||
      (!row.m.decision && card.querySelector('h3')?.textContent !== row.m.reason)
    )
      card.remove();
    else pending.delete(card.dataset.key);
  }
  for (const [key, row] of pending) {
    const card = decisionCard(row);
    card.dataset.key = key;
    card.dataset.generation = String(row.m.generation);
    box.append(card);
  }
  if (box.id === 'roomDecisions') box.hidden = !list.length;
  else if (!list.length && !box.children.length)
    box.append(empty(tr('Nie wykryto pytań oczekujących na odpowiedź.')));
}
const graphInbox = (list) => list.filter((r) => graphWaits(r.graph));
function drawGraphInbox() {
  const list = graphInbox(visibleRooms(rooms));
  $('inboxGraphs').hidden = !list.length;
  $('inboxGraphs').replaceChildren(
    ...list.map((r) => {
      const b = button('entry card', () => openRoom(r.id, 'chat'));
      const copy = el('div');
      const gate = r.graph.stages.find((s) => s.state === 'human');
      copy.append(
        el('strong', '', graphReason(r.graph) || gate.title),
        el('p', 'muted small', projectFor(r)?.name + ' · ' + r.title),
      );
      b.append(icon('workflow'), copy, icon('arrow-right'));
      return b;
    }),
  );
  return list.length;
}
function pendingList() {
  const graphs = drawGraphInbox();
  const approvals = waiting(),
    updates = attentionInbox(visibleRooms(rooms));
  const outside = waiting(rooms).length + attentionInbox(rooms).length - approvals.length - updates.length;
  $('otherDecisions').textContent = outside ? tr('W innych projektach') + ' · ' + outside : '';
  $('decisionTotals').textContent =
    tr('Zgody') + ' · ' + approvals.length + '   /   ' + tr('Wymaga odpowiedzi') + ' · ' + updates.length;
  renderDecisions($('waiting'), approvals);
  $('approvalInfo').hidden = !approvals.length;
  $('waiting').hidden = !approvals.length && !!(updates.length || graphs);
  $('inboxUpdates').hidden = !updates.length;
  const signature = JSON.stringify(updates.map(({ r, m, kind }) => [r.id, m.id, kind, r.title]));
  if ($('inboxUpdates').dataset.version === signature) return;
  $('inboxUpdates').dataset.version = signature;
  $('inboxUpdates').replaceChildren(
    ...updates.map(({ r, m, kind }) => {
      const b = button('entry card', async () => {
        await openRoom(r.id, 'chat');
        if (page === 'room' && active?.id === r.id) $('pulseDialog').showModal();
      });
      const copy = el('div');
      copy.append(
        el('strong', '', who(m.id) + ' · ' + hints[kind]),
        el('p', 'muted small', projectFor(r)?.name + ' · ' + r.title),
      );
      b.append(avatar(m.id), copy, icon('arrow-right'));
      return b;
    }),
  );
}
function attentionInbox(list) {
  return list.flatMap((r) =>
    r.members.flatMap((m) => {
      const kind = m.activity?.signal?.kind;
      return m.state === 'running' &&
        !m.decision &&
        ['review', 'question'].includes(kind) &&
        !postponed.has(checkKey(m, r))
        ? [{ r, m, kind }]
        : [];
    }),
  );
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
    connected = true;
    $('health').className = 'flex ok';
    $('health').lastElementChild.textContent = tr('Połączono lokalnie');
    if (page === 'room' && active) {
      for (const m of list.find((r) => r.id === active.id)?.members || []) updateUsage(m);
    }
    const now = Date.now();
    for (const [key, until] of postponed) if (until <= now) postponed.delete(key);
    const updates = attentionInbox(visibleRooms(list));
    rooms = list;
    checkOutbox(list);
    voice.observe(list);
    drawProjectSessions();
    const hash = JSON.stringify(
      [
        project?.id,
        $('allDecisions').checked,
        list,
        updates.map(({ r, m, kind }) => [r.id, m.id, kind]),
        list.flatMap((r) => workers(r).map((m) => [r.id, m.id])),
      ],
      (k, v) => (k === 'activity' ? [v?.signal?.kind, v?.hasDraft] : k === 'usage' ? undefined : v),
    );
    if (hash === oldRooms) {
      if (page === 'room' && active) {
        const info = list.find((r) => r.id === active.id);
        if (info) {
          active.members = info.members;
          drawReceipt();
          noteReady();
          updateAttention();
        }
      }
      return;
    }
    oldRooms = hash;
    const pending = waiting(),
      n = pending.length + updates.length + graphInbox(visibleRooms(list)).length;
    $('decisions').classList.toggle('pending', !!n);
    $('decisions').lastElementChild.textContent = n;
    const docked = $('dock').querySelector('.count');
    docked.hidden = !n;
    docked.textContent = n;
    $('badge').classList.toggle('pending', !!n);
    if (n) $('badge').lastElementChild.textContent = tr('Do decyzji · ') + n;
    drawProjectSessions();
    document.title = (n ? '(' + n + ') ' : '') + 'ClearLOCH';
    const next = new Set();
    for (const { m, r, kind } of [...pending, ...updates]) {
      const d = m.decision;
      const key = JSON.stringify([
        r.id,
        m.id,
        m.generation,
        kind || d?.question || m.reason,
        d?.detail,
        d?.options,
      ]);
      next.add(key);
      if (!previous.has(key) && enabledNotifications() && (!kind || document.hidden)) {
        try {
          const notice = new Notification('ClearLOCH · ' + who(m.id), {
            body: kind
              ? hints[kind] + ' · ' + projectFor(r)?.name
              : tr('Agent czeka na decyzję w projekcie ') + projectFor(r)?.name,
            tag: 'loch-' + approvalKey(r, m),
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
        active.last = info.last;
        active.graph = info.graph;
        graphView.show(active);
        drawRecap({ ...active, ...info });
        if (replaced) tab(member);
        else drawLive();
      }
    }
  } catch {
    connected = false;
    oldRooms = '';
    drawProjectSessions();
    if (page === 'room' && active) updateAttention();
    if (page === 'history') historyList();
    $('health').className = 'flex';
    $('health').lastElementChild.textContent = tr('Brak połączenia');
  } finally {
    polling = false;
    roomTimer = setTimeout(syncRooms, refreshAgain ? 45 : document.hidden ? 2500 : 850);
    refreshAgain = false;
  }
}

// A check-in is advisory. Only the normal composer can send feedback.
const postponed = new Map();
$('pulseBar').onclick = () => $('pulseDialog').showModal();
$('pulseChat').onclick = () => tab('chat');
const pulseNames = {
  ...status,
  ...hints,
  waiting: tr('Oczekuje na zgodę'),
  question: tr('Czeka na odpowiedź'),
  running: tr('Otwarty terminal'),
  exited: tr('Terminal zamknięty'),
  review: tr('Czeka na ocenę'),
  quiet: tr('Brak sygnału pracy'),
};
function drawPulse() {
  const bar = $('pulseBar'),
    list = $('pulseList');
  const values = active.members.map((m) => [m.id, displayStatus(m)]);
  const step = active.members.find((m) => displayStatus(m) === 'working' && m.activity?.signal?.detail);
  const sig = JSON.stringify([active.id, values, step?.activity.signal.detail]);
  if (bar.dataset.version === sig) return;
  bar.dataset.version = sig;
  const all = values.map(([, kind]) => kind);
  const priority = [
    'offline',
    'waiting',
    'question',
    'review',
    'working',
    'local',
    'draft',
    'blocked',
    'failed',
    'quota',
    'quiet',
    'running',
    'exited',
    'archived',
    'external',
    'done',
  ];
  const top = priority.find((k) => all.includes(k)) || 'running';
  const people = values.filter(([, k]) => k === top).map(([id]) => who(id));
  const caption = top === 'running' ? tr('Brak potwierdzenia zakończenia') : pulseNames[top];
  const names =
    top === 'local' && active.last?.created
      ? ' · ' +
        new Date(active.last.created).toLocaleTimeString(english ? 'en-GB' : 'pl-PL', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : ['waiting', 'question', 'review', 'working', 'blocked', 'quota', 'draft', 'failed'].includes(top)
        ? ' · ' + (people.length === 1 ? people[0] : people.length)
        : '';
  bar.dataset.state = top;
  $('pulseTitle').textContent = caption + names;
  const lines = [];
  for (const [id, k] of values) {
    let b = [...list.children].find((n) => n.dataset.agent === id);
    if (!b) {
      b = button('pulseAgent', () => tab(id));
      b.dataset.agent = id;
      b.append(avatar(id), el('strong', '', who(id)), el('span', ''), icon('chevron-right'));
      list.append(b);
    }
    b.dataset.state = k;
    b.children[2].textContent = pulseNames[k];
    lines.push([id, k]);
  }
  for (const row of [...list.children]) if (!values.some(([id]) => id === row.dataset.agent)) row.remove();
  $('pulseTeam').replaceChildren(
    ...(top === 'working' && step
      ? [el('span', 'pulseStep', who(step.id) + ' · ' + step.activity.signal.detail)]
      : lines.map(([id, k]) => {
          const tag = el('span', 'flex');
          tag.append(el('span', 'dot ' + k), who(id) + ' · ' + pulseNames[k]);
          return tag;
        })),
  );
  bar.title = values.map(([id, k]) => who(id) + ' · ' + pulseNames[k]).join('\n');
}
let attentionKey, rosterKey;
function checkKey(m, room = active) {
  return [room.id, m.id, m.generation, m.activity?.changedAt, displayStatus(m)].join('/');
}
function previewURL(item) {
  return (
    'data:image/' + (item.name.endsWith('jpg') ? 'jpeg' : item.name.split('.').pop()) + ';base64,' + item.data
  );
}
async function showWork(m, b) {
  const ticket = serial,
    room = active.id,
    agent = m.id;
  b.disabled = true;
  try {
    const list = await api('previews', { room });
    if (ticket !== serial) return;
    if (!list.some((item) => item.agent === agent)) return tab(agent);
    const item = await api('preview', { room, agent });
    if (ticket === serial && b.isConnected && !document.querySelector('dialog[open]'))
      viewImage(previewURL(item), who(agent) + ' · ' + item.name);
  } catch {
    if (ticket === serial) tab(agent);
  } finally {
    b.disabled = false;
  }
}
function writeFeedback(m, text) {
  $('pulseDialog').close();
  const field = $('noteText');
  const current = active.members.find((a) => a.id === m.id);
  if (!current || checkKey(current) !== checkKey(m) || current.state !== 'running' || sendingNote)
    return toast(tr('Zmienił się stan agenta. Sprawdź terminal.'));
  if (field.value || noteImages.length) {
    toast(tr('Masz już szkic. Wyślij go lub wyczyść przed przygotowaniem odpowiedzi.'));
  } else {
    $('noteTarget').value = m.id;
    field.value = text;
    field.oninput();
    if (text) toast(tr('Szkic do sprawdzenia. Wyślij, gdy będzie gotowy.'));
  }
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: 'center' });
}
function showReset(timer, reset) {
  timer.dataset.value = reset;
  timer.textContent = reset.replace(/(\d[a-z]+)(?=\d)/gi, '$1 ');
}
function attentionRow(m, signal, group) {
  const { kind, detail, reset } = signal;
  const row = el('article', 'checkIn ' + kind),
    copy = el('div', 'checkCopy'),
    actions = el('div', 'checkActions');
  const multiple = group.length > 1;
  const title = el('div', 'checkTitle');
  title.append(el('strong', '', multiple ? tr('Zespół') : who(m.id)), el('span', '', hints[kind]));
  const body = el('p');
  if (kind === 'quota') {
    if (reset) {
      const timer = el('span');
      timer.dataset.reset = m.id;
      timer.setAttribute('aria-live', 'off');
      showReset(timer, reset);
      body.append(tr('Czas do odnowienia według terminala') + ' · ', timer);
    } else body.textContent = tr('Sprawdź w terminalu, kiedy limit się odnowi.');
  } else if (kind === 'quiet') {
    body.textContent =
      tr('Brak nowych informacji od co najmniej') +
      ' ' +
      quietMinutes.value +
      ' min. ' +
      (multiple ? group.map((a) => who(a.id)).join(', ') : tr('Zadanie może nadal trwać.'));
  } else body.textContent = detail || tr('Szczegóły znajdziesz w terminalu.');
  copy.append(title, body);
  function action(label, glyph, click, accent = false) {
    const b = button('btn' + (accent ? ' reply' : ''), click);
    b.append(icon(glyph), label);
    actions.append(b);
    return b;
  }
  function draft(label, glyph, text, accent = true) {
    const b = action(label, glyph, () => writeFeedback(m, text), accent);
    b.title = tr('Przygotuj szkic') + ' · ' + who(m.id);
  }
  if (kind === 'quiet') {
    const pick = el('select');
    if (multiple) {
      pick.setAttribute('aria-label', tr('Kogo zapytać o postęp'));
      for (const a of group) pick.add(new Option(who(a.id), a.id));
      actions.append(pick);
    }
    action(
      tr('Zapytaj o postęp'),
      'message-circle',
      () =>
        writeFeedback(
          group.find((a) => a.id === pick.value) || m,
          tr(
            'Na jakim etapie jesteś? Napisz krótko, co jest gotowe i czy potrzebujesz mojej oceny lub decyzji.',
          ),
        ),
      true,
    );
  } else if (kind === 'review' || kind === 'done') {
    action(tr('Pokaż wynik'), 'eye', (e) => {
      $('pulseDialog').close();
      showWork(m, e.currentTarget);
    });
    draft(tr('Poprawki'), 'pencil', tr('Proszę o poprawki. '), false);
    if (kind === 'review') draft(tr('Akceptuję'), 'check', tr('Akceptuję przedstawiony wynik.'));
  } else {
    action(tr('Otwórz terminal'), 'square-terminal', () => tab(m.id));
    if (kind !== 'quota') draft(tr('Odpowiedz'), 'reply', '');
  }
  const later = button(
    'checkLater',
    () => {
      for (const a of group) postponed.set(checkKey(a), Date.now() + 600000);
      updateAttention();
      toast(tr('Przypomnienie odłożone na 10 min.'));
    },
    tr('Przypomnij za 10 min') + ' · ' + group.map((a) => who(a.id)).join(', '),
  );
  later.append(icon('clock-3'), el('span', '', tr('Odłóż na 10 min')));
  row.append(avatar(multiple ? 'hub' : m.id), copy, actions, later);
  return row;
}
function updateAttention(force = false) {
  drawPulse();
  drawChatProgress();
  const drafts = active.members.filter((m) => m.state === 'running' && m.activity?.hasDraft && !sendingNote);
  const strip = $('terminalDrafts'),
    draftIds = drafts.map((m) => m.id).join(',');
  if (strip.dataset.ids !== draftIds) {
    strip.dataset.ids = draftIds;
    strip.hidden = !drafts.length;
    strip.replaceChildren(
      el('strong', '', tr('Niewysłany tekst w terminalu')),
      el('span', 'small', tr('Sprawdź szkic. Kolejna wiadomość go nie nadpisze.')),
      ...drafts.map((m) => {
        const view = button('btn', () => tab(m.id));
        view.append(icon('square-terminal'), who(m.id) + ' · ' + tr('Pokaż szkic'));
        return view;
      }),
    );
  }
  const box = $('attention');
  const roster = JSON.stringify([active.id, member, active.members.map((m) => [m.id, displayStatus(m)])]);
  if (roster !== rosterKey) {
    rosterKey = roster;
    drawRoster();
  }
  const visible = active.members.filter((m) => {
    const hint = hintFor(m);
    return (
      hint &&
      hint.kind !== 'working' &&
      !(hint.kind === 'quiet' && (m.activity?.hasDraft || displayStatus(m) === 'local')) &&
      !postponed.has(checkKey(m))
    );
  });
  const key = JSON.stringify([
    active.id,
    quietMinutes.value,
    visible.map((m) => [checkKey(m), hintFor(m).detail, Boolean(hintFor(m).reset)]),
  ]);
  if (key === attentionKey) {
    // Keep focus and avoid re-announcing the panel on countdown ticks.
    for (const m of visible) {
      const reset = hintFor(m).reset;
      if (!reset) continue;
      const timer = box.querySelector('[data-reset="' + m.id + '"]');
      if (timer && timer.dataset.value !== reset) showReset(timer, reset);
    }
    return;
  }
  attentionKey = key;
  const quiet = visible.filter((m) => displayStatus(m) === 'quiet');
  const rows = visible
    .filter((m) => displayStatus(m) !== 'quiet')
    .map((m) => attentionRow(m, hintFor(m), [m]));
  if (quiet.length) rows.push(attentionRow(quiet[0], hintFor(quiet[0]), quiet));
  box.hidden = !rows.length;
  box.replaceChildren(...rows);
}
function drawLive() {
  drawControls();
  drawCrew();
  renderDecisions(
    $('roomDecisions'),
    waiting().filter(({ r }) => r.id === active.id),
  );
  updateAttention(true);
}
function drawRoster() {
  drawCrew();
  $('tablist').replaceChildren();
  for (const m of active.members) {
    if (['external', 'archived'].includes(m.state)) continue;
    const state = displayStatus(m);
    const b = button(
      'flex' + (member === m.id ? ' selected' : ''),
      () => tab(m.id),
      who(m.id) + ' · ' + (hints[state] || status[state]),
    );
    b.append(el('span', 'dot ' + state), who(m.id));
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
    tr('Wiadomości od agentów') + ' · ' + record.messageCount + (record.more ? '+' : ''),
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
      s.account && (english ? 'Account' : 'Konto') + ' · ' + (meta.accounts?.find((x) => x.id === s.account)?.name || '—'),
      s.access && (english ? 'Whole computer' : 'Cały komputer'),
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
  drawProjectSessions();
  history.replaceState(null, '', '#session/' + id);
  $('roomName').textContent = record.title;
  drawRecap(record);
  graphView.show(record);
  voice.draw();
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
  if (active.stageGraph && !previous) {
    localStorage['loch.graph.' + project.id] = JSON.stringify({ ...active.stageGraph, edited: true });
    graphEditor.key = '';
    if (project.strategy === 'graph') drawGraphEditor();
    else save(team, 'graph');
  }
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
  $('pulseDialog').close();
  repaintNotes = null;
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
  if (member === 'chat') {
    $('feed').replaceChildren();
    repaintNotes = () => {
      if (current === serial) renderConversation([]);
    };
    if (notesFor(active).length) repaintNotes();
    conversation(current);
  } else if (chosen.state === 'failed') {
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
// Local receipts never go through the agent channel or into a continuation prompt.
let repaintNotes = null;
const noteLogs = new Map();
const notesKey = (r) => ['loch.notes.v1', r.project, r.id, r.created].join('/');
function notesFor(r) {
  const key = notesKey(r);
  if (!noteLogs.has(key)) {
    let rows = [];
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || '[]');
      if (Array.isArray(saved))
        rows = saved
          .slice(0, 40)
          .filter(
            (row) =>
              Number.isFinite(row?.created) &&
              typeof row.body === 'string' &&
              Array.isArray(row.targets) &&
              row.targets.length &&
              row.targets.every(
                (t) =>
                  r.members.some((m) => m.id === t?.id) &&
                  ['sent', 'failed', 'pending', 'unknown', 'queued', 'cancelled', 'expired'].includes(
                    t.state,
                  ),
              ),
          );
      for (const row of rows)
        for (const t of row.targets) {
          if (t.state === 'pending') t.state = 'unknown';
          if (t.state === 'queued') t.state = 'cancelled';
        }
    } catch {
      /* Storage is optional. The current page still has its receipts. */
    }
    noteLogs.set(key, rows);
  }
  return noteLogs.get(key);
}
function changedNotes(r) {
  const rows = notesFor(r);
  try {
    if (rows.length) sessionStorage.setItem(notesKey(r), JSON.stringify(rows));
    else sessionStorage.removeItem(notesKey(r));
  } catch {
    /* Keep the in-memory copy. */
  }
  if (active && notesKey(active) === notesKey(r) && page === 'room') {
    drawReceipt();
    repaintNotes?.();
  }
}
const sidePrefix = /^\/(?:btw|side)(?:\s+|$)/i;
function beginNote(r, text, images, targets) {
  const command = text.trim().startsWith('/');
  const row = {
    created: Date.now(),
    images,
    side: sidePrefix.test(text.trim()),
    command,
    body: command ? '' : text.trim(),
    targets: targets.map((m) => ({ id: m.id, state: 'pending' })),
  };
  const rows = notesFor(r);
  rows.unshift(row);
  if (rows.length > 40) rows.length = 40;
  changedNotes(r);
  return row;
}
function noteStatus(row) {
  const states = {
    pending: tr('Wysyłanie…'),
    queued: tr('W kolejce'),
    cancelled: tr('Anulowano'),
    expired: tr('Wygasło'),
    sent: tr('W terminalu'),
    failed: tr('Błąd wysyłki'),
    unknown: tr('Brak potwierdzenia'),
  };
  return Object.entries(states)
    .map(([state, label]) => {
      const names = row.targets.filter((t) => t.state === state).map((t) => who(t.id));
      return names.length ? label + ' · ' + names.join(', ') : '';
    })
    .filter(Boolean)
    .join('  /  ');
}
function drawReceipt() {
  const row = notesFor(active)[0],
    wrap = $('receipt');
  wrap.hidden = !row;
  if (!row) return;
  const elapsed = Math.max(0, Math.floor((Date.now() - row.created) / 60000));
  const time = new Date(row.created).toLocaleTimeString(english ? 'en-GB' : 'pl-PL', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const pending = row.targets.some((t) => t.state === 'pending');
  const complete = row.targets.every((t) => t.state === 'sent');
  const check = $('checkTerminal');
  const single = row.targets.length === 1 ? row.targets[0].id : 'multi';
  check.hidden =
    pending ||
    !row.targets.some((t) => active.members.some((m) => m.id === t.id && running(m))) ||
    single === member;
  if (!check.hidden) {
    const text = single === 'multi' ? tr('Obok siebie') : tr('Otwórz terminal') + ' · ' + who(single);
    if (check.textContent !== text) check.textContent = text;
    check.onclick = () => tab(single);
  }
  const caption = noteStatus(row);
  if ($('receiptStatus').textContent !== caption) $('receiptStatus').textContent = caption;
  const info = row.targets.some((t) => t.state === 'queued')
    ? tr('Czeka na wolny terminal.')
    : row.targets.every((t) => ['cancelled', 'expired'].includes(t.state))
      ? tr('Wiadomość nie została wysłana.')
      : row.side && complete
        ? tr('Sprawdź odpowiedź w terminalu i wróć do głównej rozmowy.')
        : pending
          ? tr('Wysyłanie…')
          : !complete
            ? tr('Sprawdź terminal przed ponowieniem.')
            : tr('Bez potwierdzenia odczytu.');
  wrap.classList.toggle('uncertain', !pending && !complete);
  const recent = chatActivity.get(active.id);
  const last = recent?.get(single);
  const person = active.members.find((m) => m.id === single);
  let feedback = info;
  if (!row.side && !row.command && person && recent) {
    if ((complete || row.targets[0].state === 'unknown') && last > row.created)
      feedback = tr('Nowy wpis agenta w rozmowie');
    else if (complete)
      feedback = [pulseNames[displayStatus(person)], tr('Brak nowszego wpisu agenta')].join(' · ');
  }
  const label = time + (elapsed > 0 ? ' · ' + elapsed + ' min' : '') + ' · ' + feedback;
  if ($('receiptInfo').textContent !== label) $('receiptInfo').textContent = label;
}
$('receiptChat').onclick = () => {
  tab('chat');
  $('feed').scrollIntoView({ block: 'nearest' });
};
function ownNote(row) {
  const item = el('article', 'own'),
    body = el('div'),
    head = el('div', 'flex msgHeader');
  head.append(
    el('b', '', tr('Ty')),
    el('span', 'small muted', noteStatus(row)),
    el('time', 'muted small', when(row)),
  );
  const text = row.side
    ? tr('Pytanie poboczne · pominięto treść')
    : row.command
      ? tr('Polecenie terminala')
      : row.body;
  body.append(head, el('p', '', text));
  if (row.images) body.append(el('small', 'muted', tr('Screeny') + ' · ' + row.images));
  item.append(el('span', 'avatar', '↗'), body);
  return item;
}
function renderConversation(combined, more) {
  const feed = $('feed'),
    notes = notesFor(active);
  // Newest messages arrive above the reading position. Hold the visible row
  // steady and leave the newest view live when the reader is at the top.
  const anchor =
    feed.getBoundingClientRect().top < 0 &&
    [...feed.children].find((n) => n.dataset.row && n.getBoundingClientRect().bottom > 0);
  const top = anchor && anchor.getBoundingClientRect().top;
  const result = document.createDocumentFragment();
  if (notes.length) {
    const bar = el('div', 'row localNotes small muted'),
      clear = button('routeAction', () => {
        if (sendingNote) return;
        notes.length = 0;
        changedNotes(active);
      });
    clear.id = 'forgetNotes';
    clear.textContent = tr('Wyczyść moje wpisy');
    clear.disabled = notes.some((row) => row.targets.some((t) => ['pending', 'queued'].includes(t.state)));
    bar.append(el('span', '', tr('Twoje wpisy w tej karcie · bez potwierdzenia odczytu')), clear);
    result.append(bar);
  }
  let i = 0;
  // Keep the channel cursor in message-ID order even for older messages without timestamps.
  for (const m of combined) {
    while (i < notes.length && notes[i].created >= (Number(new Date(m.created)) || 0))
      result.append(ownNote(notes[i++]));
    const item = el('article', Object.hasOwn(labels, baseId(m.agent)) ? baseId(m.agent) : ''),
      text = el('div');
    const head = el('div', 'flex msgHeader');
    item.dataset.row = String(m.id);
    if (Object.hasOwn(kindNames, m.kind)) head.dataset.kind = m.kind;
    head.append(
      el('b', '', Object.hasOwn(labels, baseId(m.agent)) ? who(m.agent) : m.agent),
      el('span', 'small muted', kindNames[m.kind] || m.kind),
    );
    if (m.created) head.append(el('time', 'muted small', when(m)));
    text.append(head, el('p', '', m.body));
    item.append(avatar(/^[a-z][a-z0-9_-]*$/.test(m.agent) ? m.agent : 'agent'), text);
    result.append(item);
  }
  while (i < notes.length) result.append(ownNote(notes[i++]));
  if (more) result.append(more);
  if (!notes.length && !combined.length) result.append(empty(tr('Tu pojawią się wiadomości z kanału LOCH.')));
  feed.replaceChildren(result);
  if (anchor) {
    const replacement = [...feed.children].find((n) => n.dataset.row === anchor.dataset.row);
    if (replacement) window.scrollBy(0, replacement.getBoundingClientRect().top - top);
  }
}
const chatActivity = new Map();
function drawChatProgress() {
  const box = $('chatProgress');
  const people = active.members.filter(running);
  box.hidden = member !== 'chat' || !people.length;
  if (box.hidden) return;
  const lastPost = chatActivity.get(active.id);
  const now = Date.now();
  const age = (time) => {
    const seconds = Math.max(0, Math.floor((now - time) / 1000));
    return seconds < 60 ? seconds + ' s' : Math.floor(seconds / 60) + ' min';
  };
  const rows = people.map((m) => {
    const state = displayStatus(m);
    const detail = state === 'working' ? m.activity.signal.detail : '';
    const changed = connected && m.activity?.changedAt;
    const post = lastPost?.get(m.id);
    const timing = [
      changed && tr('Zmiana w terminalu') + ' · ' + age(changed),
      post && tr('Ostatni wpis') + ' · ' + age(post),
    ].filter(Boolean).join('   /   ');
    return [m.id, state, detail || pulseNames[state], timing];
  });
  const signature = JSON.stringify(rows);
  if (box.dataset.signature === signature) return;
  box.dataset.signature = signature;
  // Keep the rows in team order and only update text. Never append terminal
  // activity to the shared chat or move its history on a spinner repaint.
  rows.forEach(([id, state, title, timing], i) => {
    let row = box.children[i];
    if (!row || row.dataset.id !== id) {
      const next = button('chatStep', () => tab(id));
      next.dataset.id = id;
      next.append(el('span'), el('b', '', who(id)), el('span', 'truncate'), el('span', 'muted small truncate'));
      if (row) row.replaceWith(next);
      else box.append(next);
      row = next;
    }
    row.children[0].className = 'dot ' + state;
    row.children[2].textContent = title;
    row.children[3].textContent = timing;
    row.title = [tr('Otwórz terminal'), who(id), title, timing].filter(Boolean).join(' · ');
  });
  while (box.children.length > rows.length) box.lastElementChild.remove();
}
async function conversation(current, prior = '', previousRows = [], atEnd = false) {
  if (serial !== current) return;
  try {
    const rows = await api('messages', { room: active.id });
    if (serial !== current) return;
    const version = JSON.stringify([rows, previousRows.length, atEnd]);
    if (prior !== version) {
      const recent = new Map();
      for (const msg of rows)
        if (msg.created)
          recent.set(msg.agent, Math.max(recent.get(msg.agent) || 0, Number(new Date(msg.created)) || 0));
      chatActivity.set(active.id, recent);
      drawChatProgress();
      drawReceipt();
      const combined = Array.from(
        new Map([...previousRows, ...rows].map((m) => [m.id, m])).values(),
      ).reverse();
      let more;
      if (rows.length === 100 && !atEnd) {
        more = button('btn', async () => {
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
      }
      repaintNotes = () => {
        if (current === serial) renderConversation(combined, more);
      };
      repaintNotes();
      prior = version;
    }
  } finally {
    if (current === serial)
      setTimeout(() => conversation(current, prior, previousRows, atEnd), document.hidden ? 3500 : 850);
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
          img.src = previewURL(item);
          img.onclick = () => viewImage(img.src, item.name);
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
  updateComparison();
}
// Compare the current set of terminal runs. A missing total is not a zero.
const soloRuns = new Map();
const soloReference = new Map();
let teamReadings = [];
function runKey() {
  return notesKey(active) + '/' + active.members.map((m) => [m.id, m.generation].join(':')).join(',');
}
function updateComparison() {
  if (!active) return;
  const field = $('soloTokens');
  if (!usagePaused) teamReadings = active.members.map((m) => ({ usage: readings.get(m.id) }));
  const result = compareUsage(teamReadings, field.valueAsNumber);
  $('comparePanel').hidden = active.members.length < 2;
  const capture = $('saveSolo');
  capture.hidden = active.members.length !== 1 || !result.complete || !result.total;
  const saved = soloReference.get(active.project);
  if (!capture.hidden) {
    const same = saved?.key === runKey() && saved.total === result.total;
    capture.textContent = same ? tr('Pomiar solo zapisany') : tr('Zapisz pomiar solo');
    capture.disabled = same;
    capture.onclick = () => {
      soloReference.set(active.project, {
        key: runKey(),
        room: active.id,
        agent: active.members[0].id,
        total: result.total,
      });
      updateComparison();
    };
  }
  const use = $('useSolo');
  use.hidden = !saved;
  if (saved) {
    const caption =
      tr('Użyj pomiaru') +
      ' · ' +
      who(saved.agent) +
      ' · ' +
      saved.room +
      ' · ' +
      tokenFormat.format(saved.total);
    if (use.textContent !== caption) use.textContent = caption;
    use.onclick = () => {
      field.value = String(saved.total);
      field.oninput();
    };
  }
  const output = $('teamComparison');
  const title =
    tr('Zespół') +
    ' · ' +
    (result.total === null ? '—' : tokenFormat.format(result.total)) +
    ' ' +
    tr('tok.') +
    (!result.complete ? ' (' + result.measured + '/' + result.count + ')' : '');
  if ($('teamTotal').textContent !== title) $('teamTotal').textContent = title;
  let text;
  if (!result.complete) {
    const missing = active.members
      .filter((m, i) => !compareUsage([teamReadings[i] || {}]).complete)
      .map((m) => who(m.id));
    text = tr('Brak pełnych sum') + ' · ' + missing.join(', ');
  } else if (result.baseline === null) text = tr('Podaj dodatni, całkowity wynik solo.');
  else if (!result.delta) text = tr('Tyle samo tokenów');
  else {
    const percent = Math.abs(result.percent);
    const value =
      percent < 0.1
        ? english
          ? '<0.1'
          : '<0,1'
        : percent.toLocaleString(english ? 'en-US' : 'pl-PL', { maximumFractionDigits: 1 });
    text =
      tokenFormat.format(Math.abs(result.delta)) +
      ' ' +
      (result.delta < 0 ? tr('tok. mniej') : tr('tok. więcej')) +
      ' (' +
      value +
      '%)';
  }
  output.classList.toggle('saving', result.delta < 0);
  output.classList.toggle('extra', result.delta > 0);
  if (output.textContent !== text) output.textContent = text;
}
$('soloTokens').oninput = () => {
  soloRuns.set(runKey(), $('soloTokens').value);
  updateComparison();
};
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
async function deliver(r, m, text, queued = false) {
  const key = approvalKey(r, m);
  if (!text.trim() || text.length > 4000 || /[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(text))
    throw Error(tr('Sprawdź treść wiadomości.'));
  const run = async () => {
    const current = r.members.find((a) => a.id === m.id);
    if (
      page !== 'room' ||
      active !== r ||
      !current ||
      current.generation !== m.generation ||
      !running(current) ||
      (queued && (!connected || document.hidden || queueState(current, m.generation) !== 'ready'))
    )
      throw Error(tr('Zmienił się stan agenta. Sprawdź terminal.'));
    if (current.state === 'waiting') throw Error(tr('Najpierw odpowiedz na pytanie agenta.'));
    const target = { room: r.id, agent: m.id };
    try {
      const result = meta.messageVersion
        ? await api('message', { ...target, generation: m.generation, text, ...(queued ? { queued: true } : {}) })
        : await legacyMirror(target).message(text, queued);
      if (!result.ok) throw Error(tr('Brak potwierdzenia. Sprawdź terminal przed ponowieniem.'));
    } catch (error) {
      // The paste may have reached the terminal even if the response was lost.
      error.uncertain = !error.rejected;
      throw error;
    }
  };
  if (navigator.locks) await navigator.locks.request('clear-loch/' + key, run);
  else await run();
}
function recipients() {
  const id = $('noteTarget').value;
  return active?.members.filter((m) => running(m) && (id === 'all' || id === m.id)) || [];
}
// Only ordinary notes explicitly queued by this tab can be delivered later.
// Combine additions for the same recipient into a single turn. No history,
// commands or approvals are replayed. A reload cancels pending deliveries.
const outbox = new Map();
const queueTTL = 15 * 60000;
const queuedFor = (r, m) => outbox.get(approvalKey(r, m));
const routeFor = (r, m, text) => noteRoute(m, text, !!queuedFor(r, m));
function enqueueNote(r, m, message, receipt, index) {
  const key = approvalKey(r, m);
  const item = outbox.get(key) || {
    key, r, m, created: Date.now(), body: '', parts: [], state: queueState(m, m.generation),
  };
  const body = [item.body, message].filter(Boolean).join('\n\n');
  if (item.m.generation !== m.generation || item.sending || body.length > 4000 || item.parts.length >= 8)
    throw Error(tr('Sprawdź kolejkę przed wysłaniem.'));
  item.body = body;
  item.preview = [item.preview, receipt.body || tr('Screeny') + ' · ' + receipt.images]
    .filter(Boolean)
    .join(' · ');
  item.readyAt = 0;
  receipt.targets[index].state = 'queued';
  item.parts.push(receipt.targets[index]);
  outbox.set(key, item);
}
function finishQueue(item, state) {
  if (outbox.get(item.key) !== item) return;
  outbox.delete(item.key);
  for (const part of item.parts) part.state = state;
  changedNotes(item.r);
  if (page === 'room') noteReady();
}
async function submitQueued(item, r) {
  item.sending = true;
  for (const part of item.parts) part.state = 'pending';
  changedNotes(r);
  try {
    await deliver(r, item.m, item.body, true);
    finishQueue(item, 'sent');
  } catch (error) {
    // A paste may already have reached the terminal. Do not retry.
    finishQueue(item, error.uncertain ? 'unknown' : 'failed');
  }
}
function checkOutbox(list) {
  const now = Date.now();
  for (const item of outbox.values()) {
    if (item.sending) continue;
    const r = list.find((r) => notesKey(r) === notesKey(item.r));
    const m = r?.members.find((a) => a.id === item.m.id);
    item.state = queueState(m, item.m.generation);
    if (item.state === 'ended' || now - item.created >= queueTTL) {
      finishQueue(item, 'expired');
      continue;
    }
    if (item.state !== 'ready' || sendingNote || page !== 'room' || active?.id !== r.id || document.hidden) {
      item.readyAt = 0;
      continue;
    }
    // Two live samples of the same empty editor avoid transient redraws.
    if (!item.readyAt || item.changedAt !== m.activity.changedAt) {
      item.changedAt = m.activity.changedAt;
      item.readyAt = now;
    } else if (now - item.readyAt >= 500) submitQueued(item, active);
  }
}
function drawOutbox() {
  const panel = $('noteQueue');
  const entries = [...outbox.values()].filter((item) => notesKey(item.r) === notesKey(active));
  const signature = JSON.stringify(
    entries.map((it) => [it.key, it.state, it.parts.length, it.sending, it.created]),
  );
  if (panel.dataset.key === signature) return;
  panel.dataset.key = signature;
  panel.hidden = !entries.length;
  const conditions = {
    approval: tr('Czeka na zgodę'),
    draft: tr('Sprawdź szkic'),
    unknown: tr('Czeka na wolny terminal.'),
    ready: tr('Sprawdzam pole wpisywania…'),
  };
  panel.replaceChildren(
    ...entries.map((item) => {
      const div = el('div', 'queueItem');
      const caption = item.sending
        ? tr('Wysyłanie…')
        : conditions[item.state] || hints[item.state] || tr('W kolejce');
      const row = el('div', 'row');
      row.append(el('strong', '', who(item.m.id) + ' · ' + item.parts.length + '/8'));
      if (!item.sending) {
        const cancel = button('routeAction cancelQueued', () => {
          if (!item.sending) finishQueue(item, 'cancelled');
        });
        cancel.textContent = tr('Anuluj');
        row.append(cancel);
      }
      div.append(row, el('div', 'small', caption), el('p', 'queuePreview', item.preview));
      return div;
    }),
    el('p', 'muted small', tr('Wysyłka w otwartym pokoju przez 15 min. Odświeżenie anuluje kolejkę.')),
  );
}
window.addEventListener('beforeunload', (event) => {
  if (outbox.size || sendingNote) {
    event.preventDefault();
    event.returnValue = true;
  }
});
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
const handoffText = tr(
  'Uzgodnij na kanale LOCH przekazanie Ci koordynacji tego etapu. Zaczekaj na potwierdzenie obecnego koordynatora. Zachowaj podział plików i uprawnienia.',
);
function guidance(text, targets, hasImages) {
  $('askInChat').hidden = !text.includes('?') || text.startsWith('/') || text.length > 3840;
  $('noteText').classList.toggle('handoffDraft', text.startsWith(handoffText));
  const selected = $('noteTarget').value,
    side = sidePrefix.test(text);
  const canAsk =
    targets.length === 1 &&
    selected !== 'all' &&
    ['codex', 'claude'].includes(baseId(selected)) &&
    targets[0].state === 'running' &&
    !['quota', 'blocked'].includes(displayStatus(targets[0])) &&
    active.strategy !== 'review';
  const invalidSide =
    side && (!canAsk || hasImages || text.includes('\n') || !text.replace(sidePrefix, '').trim());
  const sideAction = $('sideQuestion');
  sideAction.hidden =
    !side &&
    (!canAsk ||
      hasImages ||
      text.startsWith('/') ||
      text.includes('\n') ||
      targets.some((m) => m.activity?.hasDraft || queuedFor(active, m)));
  sideAction.disabled = sendingNote || (!side && text.length > 3995);
  sideAction.setAttribute('aria-pressed', String(side));
  sideAction.textContent = side ? tr('Wróć do wiadomości') : tr('Pytanie /btw');
  const members = active.members.map((m) => ({ ...m, activity: { ...m.activity, signal: hintFor(m) } }));
  const tip = recommendLead(text || active.task, members, active.team);
  const suggest = $('suggestTarget'),
    advise = $('leadAdvice');
  const eligible =
    tip.id && !text.startsWith('/') && !text.startsWith(handoffText) && members.filter(running).length > 1;
  suggest.hidden = !eligible || selected === tip.id || !(text || hasImages || selected === 'all');
  if (!suggest.hidden) {
    suggest.disabled = sendingNote;
    suggest.textContent = tr('Tylko') + ' ' + who(tip.id);
    suggest.title = specialties[tip.reason];
    suggest.onclick = () => {
      $('noteTarget').value = tip.id;
      $('noteTarget').onchange();
      $('noteText').focus();
    };
  }
  const lead = active.team[0]?.id;
  advise.hidden = !eligible || active.strategy !== 'team' || lead === tip.id || !(text || hasImages);
  if (!advise.hidden) {
    advise.querySelector('summary').textContent = tr('Zmiana koordynacji') + ' · ' + who(tip.id);
    $('leadWhy').textContent =
      tr('Na starcie') +
      ' · ' +
      who(lead) +
      '. ' +
      specialties[tip.reason] +
      ' → ' +
      who(tip.id) +
      '. ' +
      tr('Przygotujesz szkic do uzgodnienia z zespołem.');
    $('suggestLead').disabled = sendingNote || text.length + handoffText.length + 2 > 4000;
    $('suggestLead').onclick = () => {
      $('noteTarget').value = tip.id;
      const field = $('noteText');
      field.value = [handoffText, field.value.trim()].filter(Boolean).join('\n\n');
      advise.open = false;
      field.oninput();
      field.focus();
      field.setSelectionRange(0, 0);
      field.scrollTop = 0;
    };
  }
  const tipText = $('routeHint');
  const blocked = targets
    .filter((m) => ['blocked', 'quota'].includes(displayStatus(m)))
    .map((m) => who(m.id));
  const copies =
    selected === 'all' && targets.length > 1
      ? tr('Kopie wiadomości') + ' · ' + targets.length + (eligible ? ' → 1' : '')
      : '';
  const hint = side
    ? invalidSide
      ? tr('Wpisz jedno pytanie bez obrazów do Codexa lub Claude w trybie pracy.')
      : tr('Osobna odpowiedź w terminalu. Po niej wróć do głównej rozmowy. Pytanie też zużywa tokeny.')
    : blocked.length
      ? [tr('Blokada lub limit') + ' · ' + blocked.join(', '), copies].filter(Boolean).join(' / ')
      : copies;
  tipText.hidden = !hint;
  if (tipText.textContent !== hint) tipText.textContent = hint;
  $('guidance').hidden = sideAction.hidden && suggest.hidden && advise.hidden && !hint;
  return invalidSide;
}
$('sideQuestion').onclick = () => {
  const field = $('noteText'),
    value = field.value.trimStart();
  field.value = sidePrefix.test(value) ? value.replace(sidePrefix, '') : '/btw ' + value;
  field.oninput();
  field.focus();
};
function noteReady() {
  if (!active) return;
  drawOutbox();
  const targets = recipients();
  const hasImages = noteImages.length > 0;
  const text = $('noteText').value.trim();
  const invalidSide = guidance(text, targets, hasImages);
  const existing = targets.map((m) => queuedFor(active, m)).filter(Boolean);
  const commandDuringQueue = existing.length && text.startsWith('/');
  const busyTargets = targets.filter((m) => routeFor(active, m, text) === 'queue');
  const blocked = targets.find((m) => routeFor(active, m, text) === 'blocked');
  const full =
    commandDuringQueue ||
    existing.some((it) => it.sending || it.parts.length >= 8 || it.body.length + text.length + 2 > 4000);
  if (commandDuringQueue || busyTargets.length) {
    $('guidance').hidden = $('routeHint').hidden = false;
    const immediate = targets.filter((m) => !busyTargets.includes(m));
    $('routeHint').textContent = full
      ? tr('Sprawdź kolejkę przed wysłaniem.')
      : [
          immediate.length && tr('Teraz') + ' · ' + immediate.map((m) => who(m.id)).join(', '),
          (existing.length ? tr('Dołącz do kolejki') : tr('Do kolejki')) + ' · ' +
            busyTargets.map((m) => who(m.id)).join(', '),
        ].filter(Boolean).join(' / ');
  }
  const command = (hasImages || $('noteTarget').value === 'all') && text.startsWith('/');
  $('noteAttach').disabled =
    $('noteTarget').disabled =
    $('noteGallery').inert =
    $('noteText').readOnly =
      sendingNote;
  $('noteSend').disabled =
    sendingNote ||
    !targets.length ||
    !!blocked ||
    full ||
    command ||
    invalidSide ||
    (!text && !hasImages);
  $('noteHint').textContent = sendingNote
    ? tr('Wysyłanie…')
    : full
      ? tr('Sprawdź kolejkę przed wysłaniem.')
      : blocked
        ? blocked.activity?.hasDraft
          ? tr('Sprawdź szkic')
          : tr('Czeka na zgodę')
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
  if (!$('askInChat').hidden && $('requestReply').checked) {
    text =
      text.trim() +
      ' ' +
      tr('Odpowiedz mi krótko w kanale LOCH tego pokoju. Podaj postęp i co zostało do zrobienia.');
  }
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
  noteReady();
  if (sendingNote || $('noteSend').disabled) return;
  const r = active,
    targets = recipients(),
    pictures = noteImages,
    draft = noteDrafts.get(r.id);
  const text = $('noteText').value;
  const defer = targets.map((m) => routeFor(r, m, text) === 'queue');
  const pendingHints = targets.map((m) => hintFor(m) && checkKey(m));
  sendingNote = true;
  noteReady();
  const receipt = beginNote(r, text, pictures.length, targets);
  try {
    const message = await noteMessage(r, text, pictures);
    const results = await Promise.allSettled(
      targets.map(async (m, i) => {
        try {
          if (defer[i]) return enqueueNote(r, m, message, receipt, i);
          await deliver(r, m, message);
          receipt.targets[i].state = 'sent';
        } catch (error) {
          receipt.targets[i].state = error.uncertain ? 'unknown' : 'failed';
          throw error;
        } finally {
          changedNotes(r);
        }
      }),
    );
    results.forEach((result, i) => {
      if (result.status === 'fulfilled' && pendingHints[i])
        postponed.set(pendingHints[i], Date.now() + 60000);
    });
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
    toast(
      defer.some(Boolean)
        ? noteStatus(receipt)
        : tr('Wysłano do terminala') + ' · ' + targets.map((m) => who(m.id)).join(', '),
    );
  } catch (e) {
    for (const t of receipt.targets) if (t.state === 'pending') t.state = 'failed';
    changedNotes(r);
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
  const key = JSON.stringify([
    active.id,
    roster.map((m) => [m.id, m.generation, m.state]),
  ]);
  const draft = noteDrafts.get(active.id);
  if (controlsKey !== key) {
    const sameRoom = $('usageRows').dataset.room === active.id;
    if ($('usageRows').dataset.run !== runKey()) {
      usagePaused = false;
      $('usageRows').dataset.run = runKey();
    }
    $('soloTokens').value = soloRuns.get(runKey()) || '';
    if (!sameRoom) {
      $('comparePanel').open = false;
      $('leadAdvice').open = false;
      teamReadings = [];
    }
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
  if (!draft?.id && agents.some((a) => a.id === member)) $('noteTarget').value = member;
  drawReceipt();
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
    requestId: randomId(),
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
    theme: { background: '#151515', foreground: '#f4f1ea', cursor: '#b3a6ff' },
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
    if (!done && current === serial) {
      const mirror = mirrors.get(target.room + '/' + target.agent);
      if (mirror) mirror.inputEpoch++;
      enqueue('input', { data });
    }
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
      const state = displayStatus(
        active.members.find((m) => m.id === id),
        result.state,
      );
      const title = [
        who(id),
        !split && (config.model || client?.model),
        !split && efforts[config.effort || client?.effort],
        done ? tr('Koniec · kod ') + result.exitCode : hints[state] || status[state],
      ]
        .filter(Boolean)
        .join(' · ');
      if (titleEl.textContent !== title) titleEl.replaceChildren(el('span', 'dot ' + state), title);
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
const voice = new Voice({
  who,
  toast,
  room: () => (page === 'room' ? active : null),
  // One sentence is enough to start. The team, accounts and access stay as the person set them.
  async launch(text) {
    if (busy) throw Error('Poczekaj na uruchomienie zespołu.');
    if (!project?.exists) throw Error('Folder niedostępny. Sprawdź ścieżkę projektu.');
    go('create');
    const id = project.id;
    if (!projectChecks.has(id)) projectChecks.set(id, await api('checks', { project: id }).then((r) => r.checks, () => []));
    if (project.strategy !== 'graph' && !(await save(team, 'graph'))) throw Error('Nie udało się zapisać ustawień.');
    graphEditor.open(id, team.filter((a) => a.enabled).map((a) => a.id), projectChecks.get(id));
    if (graphEditor.graph?.template !== 'autopilot') graphEditor.use('autopilot');
    $('task').value = text;
    $('task').oninput();
    if ($('launch').disabled) throw Error(graphEditor.problem() || 'Włącz agenta w zespole.');
    await $('launch').onclick();
  },
  async send(text) {
    const graph = active.graph;
    // A paused team waits for an answer. Otherwise the message goes to the agent who works now.
    if (graph?.status === 'paused') {
      const { pause } = await api('graph', { room: active.id });
      await api('graph', { room: active.id, op: 'resume', ticket: pause, note: text });
      return refreshRooms();
    }
    const now = graph?.stages.find((s) => s.state === 'running')?.agent;
    if (now) {
      $('noteTarget').value = now;
      $('noteTarget').onchange();
    }
    if ($('noteText').value.trim()) throw Error('Najpierw wyślij lub usuń szkic wiadomości.');
    $('noteText').value = text;
    $('noteText').oninput();
    if ($('noteSend').disabled) {
      $('noteText').value = '';
      $('noteText').oninput();
      throw Error('Żaden agent nie czeka teraz na wiadomość.');
    }
    await $('noteSend').onclick();
  },
});
const connect = new Connect({
  api,
  toast,
  avatar,
  icon,
  who,
  size: () => Number(saved.font || 14),
  meta: () => meta,
  changed(reply) {
    // The project settings may have lost a removed account.
    if (reply.accounts) meta.accounts = reply.accounts;
    if (!reply.projects) return;
    meta.projects = reply.projects;
    const now = meta.projects.find((p) => p.id === project?.id);
    if (!now) return;
    project = now;
    team = team.map((s) => (s.account && !meta.accounts.some((a) => a.id === s.account) ? { ...s, account: '' } : s));
    drawTeam();
  },
});
function prefs() {
  connect.settings();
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
  if (route === '#friends') {
    go('friends');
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
  $('import').hidden = $('addProject').hidden = !!meta.device;
  $('version').textContent = meta.version ? 'v' + meta.version : '';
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
