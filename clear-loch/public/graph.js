// Stage graph editor and live view. The server validates every graph and owns all transitions.
const { t: tr, lang } = window.I18N;
const pl = lang !== 'en';
const say = (polish, english) => (pl ? polish : english);

const outcomes = {
  passed: say('zaliczony', 'passed'),
  blocked: say('blokada', 'blocked'),
  failed: say('nie przeszło', 'failed'),
  wrong_result: say('zły wynik', 'wrong result'),
  missing_input: say('brak danych', 'missing input'),
  wrong_design: say('zły projekt', 'wrong design'),
};
const kindNames = {
  agent: say('Agent', 'Agent'),
  check: say('Komenda', 'Command'),
  human: say('Twoja decyzja', 'Your decision'),
};
const stateNames = {
  waiting: say('Czeka', 'Waiting'),
  running: say('Pracuje', 'Working'),
  checking: say('Sprawdza', 'Checking'),
  human: say('Czeka na Ciebie', 'Needs you'),
  passed: say('Zaliczony', 'Passed'),
};
const reasons = {
  attempts: say('Wyczerpano próby etapu', 'The stage used all its attempts'),
  runs: say('Wyczerpano limit uruchomień', 'The run limit was reached'),
  time: say('Wyczerpano limit czasu', 'The time limit was reached'),
  blocked: say('Agent czeka na odpowiedź', 'The agent needs an answer'),
  exited: say('Agent zakończył pracę bez raportu', 'The agent closed without a report'),
  start: say('Agent się nie uruchomił', 'The agent did not start'),
  closing: say('Poprzedni terminal nadal się zamyka', 'The previous terminal is still closing'),
  route: say('Ten wynik nie ma powrotu w grafie', 'This result has no return in the graph'),
  interrupted: say('LOCH został uruchomiony ponownie', 'LOCH was restarted'),
  error: say('LOCH nie mógł zapisać stanu', 'LOCH could not save the state'),
};
export const graphReason = (g) =>
  g.status === 'paused'
    ? reasons[g.reason] || g.reason
    : g.status === 'done'
      ? g.goal
        ? say('Cel osiągnięty', 'Goal reached')
        : (g.rounds || g.graph?.rounds) > 1
          ? say('Rundy wykorzystane', 'All rounds used')
          : say('Graf ukończony', 'Graph complete')
      : g.status === 'stopped'
        ? say('Graf zatrzymany', 'Graph stopped')
        : '';
export const graphWaits = (g) => g?.status === 'paused' || !!g?.stages.some((s) => s.state === 'human');

const el = (tag, cls = '', text = '') => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
};
const btn = (cls, text, fn) => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.onclick = fn;
  return b;
};

const item = (id, kind, title, needs, work, extra = {}) => ({
  id,
  kind,
  title,
  needs,
  work,
  check: '',
  attempts: 3,
  routes: [],
  power: 'auto',
  ...extra,
});
const back = (outcome, to) => ({ outcome, to });

// lead owns the changes, other works independently. With one agent the branches run in turn.
export function templates(lead, other, command = '') {
  // Both agents argue before one of them builds. Without a known command the reviewer tests the result.
  const autopilot = [
    item('propose', 'agent', say('Pomysł', 'Proposal'), [], say(
      'Obejrzyj obecny stan projektu i zadanie. Zaproponuj jeden następny krok, który da użytkownikowi najwięcej, i do trzech alternatyw. Podaj powód, koszt i sposób sprawdzenia. Nie zmieniaj plików.',
      'Look at the current state of the project and the task. Propose the one next step that brings the user the most, and up to three alternatives. Give the reason, the cost and how to verify it. Do not change files.',
    ), { agent: lead }),
    item('challenge', 'agent', say('Dyskusja', 'Discussion'), ['propose'], say(
      'Odpowiedz autorowi pomysłu. Sprawdź jego założenia w projekcie, wskaż słabe miejsca i zaproponuj coś lepszego, jeśli istnieje. Nie zgadzaj się z grzeczności. Nie zmieniaj plików.',
      'Answer the author of the proposal. Check the assumptions against the project, name the weak points and propose something better if it exists. Do not agree out of politeness. Do not change files.',
    ), { agent: other }),
    item('build', 'agent', say('Budowa', 'Build'), ['propose', 'challenge'], say(
      'Rozstrzygnij dyskusję, zapisz wybór z powodem i wykonaj go w całości. Dodaj test. Jesteś jedynym właścicielem zmian w plikach. Nie wdrażaj niczego do chmury.',
      'Settle the discussion, write down the choice with its reason and complete it. Add a test. You are the only owner of file changes. Do not deploy anything to the cloud.',
    ), { agent: lead, attempts: 4 }),
    ...(command
      ? [item('verify', 'check', say('Testy', 'Tests'), ['build'], '', { check: command, attempts: 4, routes: [back('failed', 'build')] })]
      : []),
    item('judge', 'agent', say('Ocena', 'Verdict'), [command ? 'verify' : 'build'], say(
      'Sprawdź wynik jak wymagający użytkownik: uruchom go, jeśli się da, i porównaj z zadaniem oraz kryteriami. Nie zmieniaj plików. Zgłoś wrong_result z dowodem albo passed i napisz, czego jeszcze brakuje.',
      'Check the result like a demanding user: run it if you can and compare it with the task and criteria. Do not change files. Report wrong_result with evidence, or passed, and say what is still missing.',
    ), { agent: other, power: 'max', attempts: 4, routes: [back('wrong_result', 'build')] }),
  ];
  return {
    autopilot: {
      label: say('Autopilot', 'Autopilot'),
      hint: say(
        'Agenci sami wybierają następny krok, dyskutują, budują i oceniają. Powtarzają rundy do osiągnięcia celu albo limitu.',
        'Agents choose the next step, argue, build and judge on their own. They repeat rounds until the goal or a limit is reached.',
      ),
      minutes: 240,
      maxRuns: 40,
      rounds: 5,
      stages: autopilot,
    },
    architecture: {
      label: say('Architektura', 'Architecture'),
      hint: say(
        'Dwa niezależne projekty, jedna decyzja, Twoja zgoda, potem budowa i test.',
        'Two independent designs, one decision, your approval, then build and test.',
      ),
      minutes: 120,
      maxRuns: 24,
      stages: [
        item('brief', 'agent', say('Wymagania', 'Requirements'), [], say(
          'Przeczytaj projekt i zadanie. Wypisz wymagania, ograniczenia, bezpieczeństwo, koszty i mierzalne kryteria. Nie zmieniaj plików. Jeśli brakuje decyzji użytkownika, zgłoś blocked.',
          'Read the project and the task. List requirements, constraints, security, cost and measurable criteria. Do not change files. If a user decision is missing, report blocked.',
        ), { agent: lead }),
        item('design_a', 'agent', say('Projekt A: najprostszy', 'Design A: simplest'), ['brief'], say(
          'Zaprojektuj najprostsze rozwiązanie spełniające wymagania: komponenty, przepływ danych, tożsamości i role, sieć, koszty, ryzyka. Zapisz projekt w notatce etapu. Nie zmieniaj plików projektu.',
          'Design the simplest solution that meets the requirements: components, data flow, identities and roles, network, cost, risks. Save it in the stage notes. Do not change project files.',
        ), { agent: lead }),
        item('design_b', 'agent', say('Projekt B: odporny', 'Design B: resilient'), ['brief'], say(
          'Niezależnie zaprojektuj rozwiązanie odporne na awarie i wzrost ruchu: komponenty, przepływ danych, tożsamości i role, sieć, koszty, ryzyka. Zapisz projekt w notatce etapu. Nie zmieniaj plików projektu.',
          'Independently design a solution that survives failures and growth: components, data flow, identities and roles, network, cost, risks. Save it in the stage notes. Do not change project files.',
        ), { agent: other }),
        item('decide', 'agent', say('Wybór i plan', 'Decision and plan'), ['design_a', 'design_b'], say(
          'Porównaj oba projekty z wymaganiami. Rozstrzygnij sprzeczności, wybierz jeden wariant i zapisz decyzję z odrzuconą alternatywą oraz planem plików do zmiany. Nie zmieniaj jeszcze plików projektu.',
          'Compare both designs with the requirements. Resolve contradictions, pick one and write down the decision, the rejected alternative and the files to change. Do not change project files yet.',
        ), { agent: lead, power: 'max', routes: [back('missing_input', 'brief')] }),
        item('approve', 'human', say('Zgoda na projekt', 'Design approval'), ['decide'], say(
          'Sprawdź decyzję i plan, zanim ktokolwiek zmieni pliki.',
          'Check the decision and the plan before anyone changes files.',
        ), { routes: [back('failed', 'decide')] }),
        item('build', 'agent', say('Budowa', 'Build'), ['approve'], say(
          'Wdróż zatwierdzony plan. Jesteś jedynym właścicielem zmian w plikach. Dodaj testy do kryteriów ukończenia. Nie wdrażaj niczego do chmury.',
          'Implement the approved plan. You are the only owner of file changes. Add tests for the acceptance criteria. Do not deploy anything to the cloud.',
        ), { agent: lead, attempts: 4, routes: [back('wrong_design', 'decide')] }),
        item('verify', 'check', say('Testy', 'Tests'), ['build'], '', { check: command, attempts: 4, routes: [back('failed', 'build')] }),
        item('review', 'agent', say('Przegląd', 'Review'), ['verify'], say(
          'Porównaj zmiany z zatwierdzonym planem i kryteriami. Sprawdź bezpieczeństwo i przypadki brzegowe. Nie zmieniaj plików. Zgłoś wrong_result z konkretnym dowodem albo passed.',
          'Compare the changes with the approved plan and criteria. Check security and edge cases. Do not change files. Report wrong_result with concrete evidence, or passed.',
        ), { agent: other, power: 'max', attempts: 4, routes: [back('wrong_result', 'build')] }),
      ],
    },
    repair: {
      label: say('Naprawa błędu', 'Bug repair'),
      hint: say(
        'Najpierw odtworzenie błędu, potem poprawka, test i niezależny przegląd.',
        'Reproduce the bug first, then patch, test and review independently.',
      ),
      minutes: 60,
      maxRuns: 16,
      stages: [
        item('reproduce', 'agent', say('Odtworzenie', 'Reproduce'), [], say(
          'Odtwórz błąd i zapisz dokładne wejście oraz obserwowany wynik. Dodaj test, który teraz nie przechodzi. Nie poprawiaj jeszcze kodu.',
          'Reproduce the bug and record the exact input and observed result. Add a test that fails now. Do not fix the code yet.',
        ), { agent: lead }),
        item('patch', 'agent', say('Poprawka', 'Patch'), ['reproduce'], say(
          'Usuń przyczynę błędu najmniejszą zmianą. Nie osłabiaj testów.',
          'Remove the cause with the smallest change. Do not weaken tests.',
        ), { agent: lead, attempts: 4, routes: [back('missing_input', 'reproduce')] }),
        item('verify', 'check', say('Testy', 'Tests'), ['patch'], '', { check: command, attempts: 4, routes: [back('failed', 'patch')] }),
        item('review', 'agent', say('Przegląd', 'Review'), ['verify'], say(
          'Sprawdź, czy poprawka usuwa przyczynę i nie psuje innych przypadków. Nie zmieniaj plików. Zgłoś wrong_result z dowodem albo passed.',
          'Check that the patch removes the cause and does not break other cases. Do not change files. Report wrong_result with evidence, or passed.',
        ), { agent: other, power: 'max', attempts: 4, routes: [back('wrong_result', 'patch')] }),
      ],
    },
    loop: {
      label: say('Szybka pętla', 'Quick loop'),
      hint: say(
        'Jeden agent pracuje, aż komenda przejdzie albo skończą się próby.',
        'One agent works until the command passes or the attempts run out.',
      ),
      minutes: 45,
      maxRuns: 8,
      stages: [
        item('build', 'agent', say('Praca', 'Work'), [], say(
          'Wykonaj zadanie i sprawdź wynik przed zgłoszeniem.',
          'Complete the task and check the result before you report it.',
        ), { agent: lead, attempts: 5, check: command }),
      ],
    },
  };
}

function depths(stages) {
  const map = new Map();
  for (const s of stages) map.set(s.id, Math.max(-1, ...s.needs.map((n) => map.get(n) ?? -1)) + 1);
  return map;
}
const ns = 'http://www.w3.org/2000/svg';
const W = 158,
  H = 62,
  GX = 46,
  GY = 18;

// Columns follow dependencies. Solid lines go forward, dashed lines show where a failure returns.
export function drawGraph(target, stages, { state = {}, selected = '', pick, who }) {
  const scroll = target.firstElementChild?.scrollLeft || 0;
  const depth = depths(stages);
  const columns = [];
  for (const s of stages) (columns[depth.get(s.id)] ||= []).push(s);
  const tall = Math.max(1, ...columns.map((c) => c.length));
  const at = new Map();
  columns.forEach((column, x) =>
    column.forEach((s, y) =>
      at.set(s.id, { x: 6 + x * (W + GX), y: 6 + ((tall - column.length) * (H + GY)) / 2 + y * (H + GY) }),
    ),
  );
  const returns = stages.flatMap((s) => s.routes.filter((r) => at.has(r.to)).map((r) => ({ from: s.id, ...r })));
  const base = tall * (H + GY) - GY + 6;
  const width = columns.length * (W + GX) - GX + 12,
    height = base + (returns.length ? 16 + Math.min(returns.length, 6) * 9 : 6);
  const canvas = el('div', 'graphCanvas');
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  svg.setAttribute('aria-hidden', 'true');
  const line = (cls, d) => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('class', cls);
    p.setAttribute('d', d);
    svg.append(p);
  };
  for (const s of stages)
    for (const n of s.needs) {
      const a = at.get(n),
        b = at.get(s.id);
      if (!a) continue;
      const x1 = a.x + W,
        y1 = a.y + H / 2,
        x2 = b.x,
        y2 = b.y + H / 2,
        mid = x2 - GX / 2;
      line(
        'edge' + (state[n]?.state === 'passed' ? ' passed' : '') + (['running', 'checking', 'human'].includes(state[s.id]?.state) ? ' live' : ''),
        `M${x1} ${y1}H${mid - 10}C${mid} ${y1} ${mid} ${y2} ${mid + 10} ${y2}H${x2 - 5}`,
      );
      line('tip', `M${x2 - 8} ${y2 - 4}L${x2 - 2} ${y2}L${x2 - 8} ${y2 + 4}`);
    }
  returns.forEach((r, i) => {
    const a = at.get(r.from),
      b = at.get(r.to),
      y = base + 10 + (i % 6) * 9,
      x1 = a.x + W / 2 + 14,
      x2 = b.x + W / 2 - 14 + (i % 3) * 9;
    line('return', `M${x1} ${a.y + H}V${y}H${x2}V${b.y + H + 6}`);
    line('tip return', `M${x2 - 4} ${b.y + H + 8}L${x2} ${b.y + H + 2}L${x2 + 4} ${b.y + H + 8}`);
  });
  canvas.append(svg);
  for (const s of stages) {
    const live = state[s.id];
    const node = btn('stage ' + s.kind + (live ? ' is-' + live.state : '') + (selected === s.id ? ' selected' : ''), '', () => pick(s.id));
    node.style.left = at.get(s.id).x + 'px';
    node.style.top = at.get(s.id).y + 'px';
    const note = live
      ? stateNames[live.state] + (live.tries ? ` · ${live.tries}/${live.limit}` : '') + (live.power === 'light' ? say(' · lżej', ' · light') : live.power === 'max' ? say(' · maks.', ' · max') : '')
      : s.kind === 'agent'
        ? who(s.agent)
        : kindNames[s.kind];
    node.append(el('b', '', s.title || '—'), el('span', '', note));
    node.title = [
      s.title,
      s.kind === 'agent' ? who(s.agent) : kindNames[s.kind],
      s.check && '$ ' + s.check,
      ...s.routes.map((r) => (outcomes[r.outcome] || r.outcome) + ' → ' + (stages.find((x) => x.id === r.to)?.title || r.to)),
    ].filter(Boolean).join('\n');
    node.setAttribute('aria-pressed', String(selected === s.id));
    canvas.append(node);
  }
  const box = el('div', 'graphScroll');
  box.append(canvas);
  target.replaceChildren(box);
  box.scrollLeft = scroll;
}

const reach = (stages, id) => {
  const found = new Set([id]);
  for (const s of [...stages].reverse()) if (found.has(s.id)) s.needs.forEach((n) => found.add(n));
  return stages.filter((s) => found.has(s.id));
};

export class GraphEditor {
  constructor(box, { who, changed }) {
    Object.assign(this, { box, who, changed, picked: '', checks: [] });
  }
  open(project, agents, checks) {
    const key = 'loch.graph.' + project;
    if (this.key !== key) {
      this.key = key;
      this.graph = null;
      this.picked = '';
      try {
        const kept = JSON.parse(localStorage.getItem(key));
        if (Array.isArray(kept?.stages) && kept.stages.every((s) => Array.isArray(s.needs) && Array.isArray(s.routes))) this.graph = kept;
      } catch {}
    }
    this.checks = checks;
    this.agents = agents;
    if (!this.graph && agents.length) this.use('architecture');
    else if (this.graph) {
      for (const s of this.graph.stages) if (s.kind === 'agent' && !agents.includes(s.agent)) s.agent = agents[0] || '';
      this.draw();
    } else this.draw();
  }
  load(graph) {
    this.graph = structuredClone(graph);
    this.picked = '';
    this.keep();
  }
  use(name) {
    const { label, hint, ...graph } = templates(this.agents[0], this.agents[1] || this.agents[0], this.checks[0])[name];
    this.graph = { template: name, done: this.graph?.done || '', ...structuredClone(graph) };
    this.picked = '';
    this.update();
  }
  keep() {
    localStorage.setItem(this.key, JSON.stringify(this.graph));
  }
  update() {
    this.keep();
    this.draw();
    this.changed();
  }
  value() {
    return {
      done: this.graph.done,
      minutes: this.graph.minutes,
      maxRuns: this.graph.maxRuns,
      rounds: this.graph.rounds || 1,
      stages: this.graph.stages,
    };
  }
  problem() {
    if (!this.graph?.stages.length) return say('Wybierz szablon grafu.', 'Choose a graph template.');
    for (const s of this.graph.stages) {
      const at = (s.title || s.id) + ' · ';
      if (!s.title.trim()) return say('Podaj nazwę każdego etapu.', 'Name every stage.');
      if (s.kind === 'agent' && !this.agents.includes(s.agent)) return at + say('wybierz agenta', 'choose an agent');
      if (s.kind === 'agent' && !s.work.trim()) return at + say('opisz pracę', 'describe the work');
      if (s.kind === 'check' && !s.check.trim()) return at + say('wpisz komendę', 'enter a command');
    }
    return '';
  }
  add() {
    const { stages } = this.graph;
    let n = stages.length + 1;
    while (stages.some((s) => s.id === 'stage_' + n)) n++;
    const last = stages.at(-1);
    stages.push(item('stage_' + n, 'agent', say('Etap ', 'Stage ') + n, last ? [last.id] : [], '', { agent: this.agents[0] }));
    this.picked = 'stage_' + n;
    this.update();
  }
  remove(id) {
    const gone = this.graph.stages.find((s) => s.id === id);
    this.graph.stages = this.graph.stages.filter((s) => s.id !== id);
    for (const s of this.graph.stages) {
      // Whatever waited for the removed stage now waits for what came before it.
      if (s.needs.includes(id)) s.needs = [...new Set([...s.needs.filter((n) => n !== id), ...gone.needs])];
      s.routes = s.routes.filter((r) => r.to !== id);
    }
    this.picked = '';
    this.update();
  }
  draw() {
    this.box.replaceChildren();
    const { graph, box } = this;
    const presets = el('div', 'graphPresets');
    const names = this.agents.length ? templates(this.agents[0], this.agents[1] || this.agents[0]) : {};
    for (const [name, t] of Object.entries(names)) {
      const b = btn('btn', t.label, () => {
        if (graph?.edited && !confirm(say('Zastąpić bieżący graf szablonem?', 'Replace the current graph with this template?'))) return;
        this.use(name);
      });
      b.title = t.hint;
      b.setAttribute('aria-pressed', String(graph?.template === name));
      presets.append(b);
    }
    box.append(presets);
    if (!graph) return box.append(el('p', 'muted', say('Włącz agenta w zespole.', 'Enable an agent in the team.')));
    box.append(el('p', 'muted small', names[graph.template]?.hint || ''));
    this.map = el('div', 'graphMap');
    box.append(this.map);
    this.redraw();
    this.form = el('div');
    box.append(this.form);
    this.drawStage();
    const done = this.field(say('Kryteria ukończenia', 'Acceptance criteria'), 'textarea', graph.done, (v) => (graph.done = v), 2000);
    done.lastElementChild.rows = 2;
    done.lastElementChild.placeholder = say(
      'Co musi działać na końcu? Każdy etap dostanie te kryteria.',
      'What must work at the end? Every stage receives these criteria.',
    );
    const limits = el('div', 'graphFields');
    limits.append(
      this.number(say('Limit czasu (min)', 'Time limit (min)'), graph.minutes, 5, 1440, (v) => (graph.minutes = v)),
      this.number(say('Limit uruchomień', 'Run limit'), graph.maxRuns, 1, 300, (v) => (graph.maxRuns = v)),
      this.number(say('Rundy', 'Rounds'), graph.rounds || 1, 1, 50, (v) => (graph.rounds = v)),
    );
    box.append(done, limits);
    this.note = el('p', 'small graphNote');
    box.append(this.note);
    this.review();
  }
  redraw() {
    drawGraph(this.map, this.graph.stages, {
      selected: this.picked,
      who: this.who,
      pick: (id) => {
        this.picked = this.picked === id ? '' : id;
        this.redraw();
        this.drawStage();
      },
    });
    if (this.graph.stages.length < 12) this.map.append(btn('routeAction', '+ ' + say('Dodaj etap', 'Add stage'), () => this.add()));
  }
  review() {
    const commands = [...new Set(this.graph.stages.map((s) => s.check?.trim()).filter(Boolean))];
    this.note.textContent =
      this.problem() ||
      (commands.length
        ? say('LOCH uruchomi w folderze projektu: ', 'LOCH will run in the project folder: ') + commands.join('  ·  ')
        : say('Ten graf nie ma komendy sprawdzającej. Wynik oceni tylko agent.', 'This graph has no check command. Only an agent judges the result.'));
    this.note.classList.toggle('warn', !!this.problem() || !commands.length);
  }
  touch(redraw = true) {
    this.graph.edited = true;
    this.keep();
    if (redraw) this.redraw();
    this.review();
    this.changed();
  }
  field(label, tag, value, set, max) {
    const wrap = el('label', 'graphField');
    const input = el(tag);
    input.maxLength = max;
    input.value = value;
    input.oninput = () => {
      set(input.value);
      this.touch();
    };
    wrap.append(el('span', '', label), input);
    return wrap;
  }
  number(label, value, min, max, set) {
    const wrap = el('label', 'graphField');
    const input = el('input');
    Object.assign(input, { type: 'number', min, max, value });
    input.onchange = () => {
      input.value = Math.min(max, Math.max(min, Math.round(Number(input.value)) || min));
      set(Number(input.value));
      this.touch(false);
    };
    wrap.append(el('span', '', label), input);
    return wrap;
  }
  select(label, options, value, set) {
    const wrap = el('label', 'graphField');
    const input = el('select');
    input.append(...options.map(([id, name]) => new Option(name, id)));
    input.value = value;
    input.onchange = () => {
      set(input.value);
      this.touch();
      this.drawStage();
    };
    wrap.append(el('span', '', label), input);
    return wrap;
  }
  drawStage() {
    const { stages } = this.graph;
    const s = stages.find((x) => x.id === this.picked);
    this.form.replaceChildren();
    if (!s) return;
    const box = el('div', 'stageForm');
    const head = el('div', 'graphFields');
    head.append(
      this.field(say('Nazwa etapu', 'Stage name'), 'input', s.title, (v) => (s.title = v), 60),
      this.select(say('Kto sprawdza lub pracuje', 'Who works or checks'), Object.entries(kindNames), s.kind, (v) => {
        s.kind = v;
        if (v === 'agent') s.agent ||= this.agents[0];
        else {
          delete s.agent;
          s.routes = s.routes.slice(0, 1).map((r) => ({ ...r, outcome: 'failed' }));
        }
        if (v === 'human') s.check = '';
      }),
    );
    if (s.kind === 'agent')
      head.append(this.select(say('Agent', 'Agent'), this.agents.map((a) => [a, this.who(a)]), s.agent, (v) => (s.agent = v)));
    if (s.kind === 'agent') {
      const power = this.select(say('Moc etapu', 'Stage power'), [
        ['auto', say('Automatyczna', 'Automatic')],
        ['max', say('Zawsze maksimum', 'Always maximum')],
        ['light', say('Drobiazg, zacznij niżej', 'Small, start lower')],
      ], s.power || 'auto', (v) => (s.power = v));
      power.title = say(
        'Działa dla agentów z mocą „Automatyczna”. Poprawki zawsze idą na maksimum.',
        'Applies to agents with automatic effort. Retries always run at the maximum.',
      );
      head.append(power);
    }
    if (s.kind !== 'human') head.append(this.number(say('Próby', 'Attempts'), s.attempts, 1, 8, (v) => (s.attempts = v)));
    box.append(head);
    if (s.kind !== 'check')
      box.append(this.field(s.kind === 'human' ? say('Co masz ocenić', 'What you will judge') : say('Co zrobić', 'What to do'), 'textarea', s.work, (v) => (s.work = v), 1800));
    if (s.kind !== 'human') {
      const field = this.field(
        s.kind === 'check' ? say('Komenda', 'Command') : say('Komenda po pracy agenta (opcjonalnie)', 'Command after the agent finishes (optional)'),
        'input', s.check || '', (v) => (s.check = v), 500,
      );
      field.lastElementChild.placeholder = this.checks[0] || 'npm test';
      field.lastElementChild.spellcheck = false;
      box.append(field);
    }
    const before = stages.slice(0, stages.indexOf(s));
    if (before.length) {
      const needs = el('fieldset', 'graphNeeds');
      needs.append(el('legend', '', say('Zaczyna po', 'Starts after')));
      for (const b of before) {
        const label = el('label'),
          input = el('input');
        input.type = 'checkbox';
        input.checked = s.needs.includes(b.id);
        input.onchange = () => {
          s.needs = before.map((x) => x.id).filter((id) => (id === b.id ? input.checked : s.needs.includes(id)));
          // A return is valid only to a stage that still comes before.
          for (const x of stages) {
            const valid = reach(stages, x.id).map((y) => y.id);
            x.routes = x.routes.filter((r) => valid.includes(r.to));
          }
          this.touch();
          this.drawStage();
        };
        label.append(input, b.title);
        needs.append(label);
      }
      box.append(needs);
    }
    const targets = reach(stages, s.id);
    const routes = el('fieldset', 'graphRoutes');
    routes.append(el('legend', '', say('Gdy coś nie wyjdzie', 'When something fails')));
    s.routes.forEach((r, i) => {
      const row = el('div', 'graphFields');
      if (s.kind === 'agent') {
        const names = ['failed', 'wrong_result', 'missing_input', 'wrong_design'];
        if (!names.includes(r.outcome)) names.push(r.outcome);
        const free = names.filter((n) => n === r.outcome || !s.routes.some((x) => x.outcome === n));
        row.append(this.select(say('Wynik', 'Outcome'), free.map((n) => [n, outcomes[n] || n]), r.outcome, (v) => (r.outcome = v)));
      }
      row.append(
        this.select(say('Wraca do', 'Returns to'), targets.map((x) => [x.id, x.title]), r.to, (v) => (r.to = v)),
        btn('routeAction', say('Usuń powrót', 'Remove return'), () => {
          s.routes.splice(i, 1);
          this.touch();
          this.drawStage();
        }),
      );
      routes.append(row);
    });
    if (s.routes.length < (s.kind === 'agent' ? 4 : 1))
      routes.append(
        btn('routeAction', '+ ' + say('Dodaj powrót', 'Add return'), () => {
          const outcome = ['failed', 'wrong_result', 'missing_input', 'wrong_design'].find((n) => !s.routes.some((r) => r.outcome === n));
          s.routes.push({ outcome, to: (targets.at(-2) || targets[0]).id });
          this.touch();
          this.drawStage();
        }),
      );
    if (!s.routes.length) routes.append(el('p', 'muted small', say('Bez powrotu graf zatrzyma się i zapyta Ciebie.', 'Without a return the graph stops and asks you.')));
    box.append(routes);
    if (stages.length > 1) box.append(btn('routeAction danger', say('Usuń etap', 'Remove stage'), () => this.remove(s.id)));
    this.form.append(box);
  }
}

const duration = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + (s % 60) + ' s' : '');
};

export class GraphView {
  constructor(box, { api, who, openAgent, toast }) {
    Object.assign(this, { box, api, who, openAgent, toast, picked: '' });
  }
  // The room list already carries a short status. Details are read only when it changes.
  async show(room) {
    if (this.room !== room.id) {
      this.room = room.id;
      this.version = this.picked = '';
      this.box.replaceChildren();
    }
    this.box.hidden = !room.graph;
    const version = JSON.stringify(room.graph);
    if (!room.graph || version === this.version) return;
    this.version = version;
    try {
      const data = await this.api('graph', { room: room.id });
      if (this.room === room.id) this.draw(data);
    } catch {
      this.version = '';
    }
  }
  async act(data) {
    try {
      this.version = '';
      this.draw(await this.api('graph', { room: this.room, ...data }), true);
    } catch (error) {
      this.toast(error.message);
    }
  }
  draw(data, force) {
    // Keep a note that the person is writing while other stages move.
    const old = this.box.querySelector('textarea');
    const draft = !force && old ? { key: old.dataset.key, value: old.value, focus: document.activeElement === old, at: old.selectionStart } : null;
    this.data = data;
    this.box.replaceChildren();
    const waitsFor = data.graph.stages.find((s) => data.stages[s.id].state === 'human');
    const passed = data.graph.stages.filter((s) => data.stages[s.id].state === 'passed').length;
    const head = el('div', 'row graphHead');
    const label = el('strong', '', graphReason(data) || (waitsFor ? say('Czeka na Twoją decyzję', 'Waiting for your decision') : say('Graf pracuje', 'Graph is running')));
    label.setAttribute('role', 'status');
    head.append(
      label,
      el('span', 'muted small', [
        ...(data.graph.rounds > 1 ? [say('Runda ', 'Round ') + (data.round || 1) + '/' + data.graph.rounds] : []),
        passed + '/' + data.graph.stages.length + ' ' + say('etapów', 'stages'),
        data.runs + '/' + data.limits.maxRuns + ' ' + say('uruchomień', 'runs'),
        duration(data.spent) + ' / ' + data.limits.minutes + ' min',
      ].join('  ·  ')),
    );
    if (data.status === 'running' || Object.values(data.stages).some((s) => ['running', 'checking'].includes(s.state)))
      head.append(btn('btn', say('Zatrzymaj graf', 'Stop graph'), () => this.act({ op: 'stop' })));
    if (data.status === 'stopped') head.append(btn('btn', say('Wznów', 'Resume'), () => this.act({ op: 'resume' })));
    this.map = el('div', 'graphMap');
    this.box.append(head, this.map);
    if (data.status === 'paused') this.ask(data.graph.stages.find((s) => s.id === data.at), data, 'resume');
    if (waitsFor && data.status !== 'stopped') this.ask(waitsFor, data, 'human');
    this.details = el('div');
    this.box.append(this.details);
    this.redraw();
    if (data.history?.length) {
      const list = el('details', 'graphLog');
      list.open = this.roundsOpen;
      list.ontoggle = () => (this.roundsOpen = list.open);
      list.append(el('summary', '', say('Poprzednie rundy', 'Earlier rounds') + ' · ' + data.history.length));
      for (const h of [...data.history].reverse()) list.append(el('strong', '', say('Runda ', 'Round ') + h.round), el('pre', '', h.summary));
      this.box.append(list);
    }
    this.drawEvents(data);
    // Bring the stage that works or waits into view on narrow screens.
    const now = this.map.querySelector('.is-human, .is-running, .is-checking');
    if (now) this.map.firstElementChild.scrollLeft = now.offsetLeft - (this.map.clientWidth - now.offsetWidth) / 2;
    const field = draft && [...this.box.querySelectorAll('textarea')].find((x) => x.dataset.key === draft.key);
    if (field) {
      field.value = draft.value;
      if (draft.focus) {
        field.focus({ preventScroll: true });
        field.setSelectionRange(draft.at, draft.at);
      }
    }
  }
  redraw() {
    drawGraph(this.map, this.data.graph.stages, {
      state: this.data.stages,
      selected: this.picked,
      who: this.who,
      pick: (id) => {
        this.picked = this.picked === id ? '' : id;
        this.redraw();
      },
    });
    this.detail();
  }
  note(key, placeholder) {
    const area = el('textarea');
    area.rows = 2;
    area.maxLength = 4000;
    area.dataset.key = key;
    area.placeholder = placeholder;
    area.setAttribute('aria-label', placeholder);
    return area;
  }
  ask(stage, data, type) {
    const box = el('div', 'graphAsk');
    const s = stage && data.stages[stage.id];
    if (type === 'human') {
      box.append(el('strong', '', stage.title), el('p', '', stage.work));
      for (const id of stage.needs) {
        const text = el('details');
        text.open = true;
        text.append(el('summary', '', data.graph.stages.find((x) => x.id === id).title), el('pre', '', data.stages[id].summary));
        box.append(text);
      }
      const note = this.note('human' + s.ticket, say('Uwagi. Wymagane, gdy odsyłasz do poprawy.', 'Notes. Required when you ask for changes.'));
      const row = el('div', 'flex');
      const target = stage.routes[0] && data.graph.stages.find((x) => x.id === stage.routes[0].to).title;
      row.append(
        btn('primary', say('Zatwierdź', 'Approve'), () => this.act({ op: 'approve', stage: stage.id, ticket: s.ticket, note: note.value })),
        btn('btn', say('Do poprawy', 'Request changes') + (target ? ' → ' + target : ''), () => this.act({ op: 'reject', stage: stage.id, ticket: s.ticket, note: note.value })),
      );
      box.append(note, row);
    } else {
      box.append(el('strong', '', (stage ? stage.title + ' · ' : '') + graphReason(data)));
      if (s?.evidence) box.append(el('pre', '', s.evidence));
      const note = this.note('pause' + data.pause, say('Odpowiedź lub wskazówka dla agenta', 'Answer or hint for the agent'));
      const more = {
        attempts: say('Pozwól na kolejną próbę', 'Allow another attempt'),
        runs: say('Dodaj 10 uruchomień', 'Add 10 runs'),
        time: say('Dodaj 30 minut', 'Add 30 minutes'),
      };
      if (stage?.kind === 'agent') box.append(note);
      box.append(btn('primary', more[data.reason] || say('Wznów', 'Resume'), () => this.act({ op: 'resume', ticket: data.pause, note: note.value })));
    }
    this.box.append(box);
  }
  detail() {
    this.details.replaceChildren();
    const stage = this.data.graph.stages.find((s) => s.id === this.picked);
    if (!stage) return;
    const s = this.data.stages[stage.id];
    const box = el('div', 'graphAsk');
    box.append(
      el('strong', '', stage.title + ' · ' + stateNames[s.state]),
      el('p', 'muted small', [
        stage.kind === 'agent' ? this.who(stage.agent) : kindNames[stage.kind],
        s.tries + '/' + s.limit + ' ' + say('prób', 'attempts'),
        s.finishedAt && s.startedAt ? duration(s.finishedAt - s.startedAt) : '',
      ].filter(Boolean).join('  ·  ')),
    );
    if (stage.work) box.append(el('p', '', stage.work));
    if (stage.check) box.append(el('pre', '', '$ ' + stage.check));
    if (s.summary) box.append(el('pre', '', s.summary));
    if (s.evidence) box.append(el('p', 'small', say('Dowód z ostatniego powrotu', 'Evidence from the last return')), el('pre', '', s.evidence));
    if (s.tried.length > 1) {
      const list = el('details');
      list.append(el('summary', '', say('Poprzednie próby', 'Earlier attempts') + ' · ' + s.tried.length), ...s.tried.map((t) => el('p', 'small', t.text)));
      box.append(list);
    }
    if (stage.kind === 'agent' && s.state === 'running') box.append(btn('btn', say('Otwórz terminal', 'Open terminal'), () => this.openAgent(stage.agent)));
    if (stage.kind !== 'human' && s.tries) {
      const note = this.note('back' + stage.id, say('Co poprawić w tym etapie?', 'What should change in this stage?'));
      box.append(note, btn('btn', say('Wróć do tego etapu', 'Return to this stage'), () => this.act({ op: 'back', stage: stage.id, note: note.value })));
    }
    this.details.append(box);
  }
  drawEvents(data) {
    const names = {
      started: say('start', 'started'),
      passed: say('zaliczony', 'passed'),
      reported: say('raport', 'report'),
      returned: say('powrót', 'returned'),
      check: say('komenda', 'command'),
      human: say('czeka na Ciebie', 'needs you'),
      paused: say('pauza', 'paused'),
      resumed: say('wznowiony', 'resumed'),
      stopped: say('zatrzymany', 'stopped'),
      done: say('ukończony', 'complete'),
      round: say('nowa runda', 'new round'),
    };
    const list = el('details', 'graphLog');
    list.open = this.logOpen;
    list.ontoggle = () => (this.logOpen = list.open);
    list.append(el('summary', '', say('Dziennik', 'Log') + ' · ' + data.events.length));
    for (const e of data.events.slice(-60).reverse())
      list.append(
        el('p', 'small', [
          new Date(e.at).toLocaleTimeString(pl ? 'pl-PL' : 'en-GB'),
          data.graph.stages.find((s) => s.id === e.stage)?.title,
          names[e.kind] || e.kind,
          e.detail,
        ].filter(Boolean).join('  ·  ')),
      );
    this.box.append(list);
  }
}
