// Accounts, phone access and friends. Everything a friend or a device sends is shown as plain text.
const { t: tr, lang } = window.I18N;
const pl = lang !== 'en';
const say = (polish, english) => (pl ? polish : english);
const $ = (id) => document.getElementById(id);
const el = (tag, cls = '', text = '') => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
};
const btn = (cls, text, fn) => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.onclick = async () => {
    b.disabled = true;
    try {
      await fn();
    } finally {
      b.disabled = false;
    }
  };
  return b;
};
const field = (label, input) => {
  const wrap = el('label', 'connectField');
  wrap.append(el('span', '', label), input);
  return wrap;
};
const input = (value, max, placeholder = '') => Object.assign(el('input'), { type: 'text', value, maxLength: max, placeholder });
const ago = (at, now) => {
  const m = Math.max(0, Math.round((now - at) / 60000));
  if (m < 1) return say('przed chwilą', 'just now');
  if (m < 60) return say(m + ' min temu', m + ' min ago');
  if (m < 1440) return say(Math.round(m / 60) + ' godz. temu', Math.round(m / 60) + ' h ago');
  return new Date(at).toLocaleDateString(pl ? 'pl-PL' : 'en-GB');
};
const stateNames = {
  working: say('pracuje', 'working'),
  waiting: say('czeka na decyzję', 'needs a decision'),
  open: say('otwarty', 'open'),
  done: say('skończył', 'done'),
};
// A computer that was working confirms its status every ten minutes. Longer silence means it is off.
const silence = 13 * 60000;

export class Connect {
  constructor(app) {
    Object.assign(this, app);
  }
  settings() {
    const remote = this.meta().device;
    $('accountsCard').hidden = $('phoneCard').hidden = !!remote;
    if (remote) return;
    this.accounts();
    this.phone();
  }

  accounts() {
    const box = $('accountsCard');
    const { accounts, providers } = this.meta();
    const able = providers.filter((p) => p.accounts && p.available);
    box.replaceChildren(
      el('h2', '', say('Konta', 'Accounts')),
      el('p', 'muted small', say(
        'Dodaj drugie konto Codex lub Claude i wybierz je w ustawieniach agenta. Hasła i tokeny zostają w programie, LOCH ich nie czyta.',
        'Add another Codex or Claude account and choose it in the agent settings. Passwords and tokens stay in the CLI. LOCH does not read them.',
      )),
    );
    for (const a of accounts) {
      const row = el('div', 'row connectRow'),
        info = el('div', 'flex'),
        text = el('div'),
        state = el('p', 'small muted', say('Sprawdzam logowanie…', 'Checking sign-in…')),
        actions = el('div', 'flex');
      text.append(el('b', '', a.name), state);
      info.append(this.avatar(a.provider), text);
      const login = btn('btn', say('Zaloguj', 'Sign in'), () => this.signin(a));
      actions.append(
        login,
        btn('routeAction danger', say('Usuń', 'Remove'), async () => {
          if (!confirm(say('Wylogować i usunąć to konto z LOCH razem z historią tego programu?', 'Sign out and remove this account from LOCH, with the CLI history kept in it?'))) return;
          this.changed(await this.api('accounts', { op: 'remove', id: a.id }));
          this.accounts();
        }),
      );
      row.append(info, actions);
      box.append(row);
      this.api('accounts', { op: 'status', id: a.id }).then(
        ({ status }) => {
          state.textContent =
            status === 'in' ? say('Zalogowane', 'Signed in') : status === 'out' ? say('Niezalogowane', 'Not signed in') : say('Nie udało się sprawdzić', 'Could not check');
          state.classList.toggle('good', status === 'in');
          login.textContent = status === 'in' ? say('Zaloguj ponownie', 'Sign in again') : say('Zaloguj', 'Sign in');
        },
        (e) => (state.textContent = e.message),
      );
    }
    if (!able.length) return;
    const form = el('div', 'connectForm');
    const provider = el('select'),
      name = input('', 40, say('np. Prywatne', 'e.g. Personal'));
    provider.append(...able.map((p) => new Option(p.name, p.id)));
    form.append(
      field(say('Program', 'CLI'), provider),
      field(say('Nazwa konta', 'Account name'), name),
      btn('btn', say('Dodaj konto', 'Add account'), async () => {
        const reply = await this.api('accounts', { op: 'add', provider: provider.value, name: name.value });
        this.changed(reply);
        this.accounts();
        this.signin(reply.accounts.find((a) => a.id === reply.id));
      }),
    );
    box.append(form);
  }

  // The CLI runs its own sign-in here, usually with a page in the browser.
  async signin(account) {
    await this.api('signin', { op: 'start', id: account.id });
    const dialog = el('dialog', 'signin'),
      head = el('div', 'row'),
      screen = el('div', 'signinScreen');
    dialog.setAttribute('aria-label', say('Logowanie', 'Sign in'));
    head.append(el('h2', '', say('Logowanie · ', 'Sign in · ') + account.name), btn('btn', say('Zamknij', 'Close'), () => dialog.close()));
    dialog.append(
      head,
      el('p', 'muted small', say('Dokończ logowanie w przeglądarce lub w tym terminalu.', 'Finish signing in in the browser or in this terminal.')),
      screen,
    );
    document.body.append(dialog);
    dialog.showModal();
    const t = new Terminal({
      cols: 100, rows: 24, fontSize: this.size(), fontFamily: 'Cascadia Mono, Consolas, monospace', cursorBlink: true,
      theme: { background: '#101014', foreground: '#e9e9ee', cursor: '#a296ff' },
    });
    const fit = new FitAddon.FitAddon();
    t.loadAddon(fit);
    t.open(screen);
    fit.fit();
    let open = true,
      after = 0,
      queue = Promise.resolve();
    const send = (data) => (queue = queue.then(() => open && this.api('signin', { id: account.id, ...data })).catch(() => {}));
    send({ op: 'resize', cols: Math.max(2, t.cols), rows: Math.max(2, t.rows) });
    // The server terminal already answers device queries.
    t.onData((data) => {
      if (!/^\x1b\[(?:[?>]|[0-9]+;[0-9]+R|0n)/.test(data)) send({ op: 'input', data });
    });
    t.focus();
    dialog.onclose = () => {
      open = false;
      t.dispose();
      dialog.remove();
      this.api('signin', { op: 'stop', id: account.id }).catch(() => {});
      this.accounts();
    };
    while (open) {
      try {
        const r = await this.api('signin', { op: 'read', id: account.id, after });
        if (!open) break;
        if (r.reset) t.reset();
        if (r.data) t.write(r.data);
        after = r.seq;
        if (r.state === 'exited') {
          if (r.exitCode === 0) {
            this.toast(say('Zalogowano: ', 'Signed in: ') + account.name);
            dialog.close();
          }
          break;
        }
      } catch {
        break;
      }
      await new Promise((done) => setTimeout(done, 250));
    }
  }

  async phone(data = {}) {
    clearTimeout(this.phoneTimer);
    let view;
    try {
      view = await this.api('phone', data);
    } catch (e) {
      this.toast(e.message);
      return;
    }
    const box = $('phoneCard');
    const known = this.devices;
    this.devices = view.devices.length;
    if (known !== undefined && this.devices > known && !view.code) this.toast(say('Telefon sparowany.', 'Phone paired.'));
    const head = el('div', 'row');
    head.append(
      el('h2', '', say('Telefon', 'Phone')),
      btn(view.enabled ? 'btn' : 'primary', view.enabled ? say('Wyłącz', 'Turn off') : say('Włącz', 'Turn on'), () => this.phone({ op: view.enabled ? 'off' : 'on' })),
    );
    box.replaceChildren(
      head,
      el('p', 'muted small', say(
        'Steruj agentami z telefonu w tej samej sieci Wi-Fi. Sparowany telefon może tyle co Ty: uruchamiać zadania, wydawać zgody i pisać w terminalach. Połączenie nie jest szyfrowane, więc używaj go tylko w domowej sieci.',
        'Control agents from a phone on the same Wi-Fi. A paired phone can do what you can: start tasks, approve requests and type in terminals. The connection is not encrypted, so use it on your home network only.',
      )),
    );
    if (view.error) box.append(el('p', 'warn small', tr(view.error)));
    if (view.url) {
      if (view.addresses.length > 1) {
        const pick = el('select');
        pick.append(...view.addresses.map((a) => new Option(a.name + ' · ' + a.ip, a.ip)));
        pick.value = new URL(view.url).hostname;
        pick.onchange = () => this.phone({ op: 'address', address: pick.value });
        box.append(field(say('Sieć', 'Network'), pick));
      }
      if (view.code) {
        const pair = el('div', 'pairing'),
          image = el('img'),
          steps = el('div');
        image.alt = say('Kod QR do sparowania telefonu', 'QR code to pair a phone');
        image.src = 'data:image/svg+xml,' + encodeURIComponent(view.qr);
        steps.append(
          el('p', '', say('Zeskanuj kod aparatem telefonu albo otwórz', 'Scan the code with the phone camera, or open')),
          el('p', 'mono', view.url),
          el('p', '', say('i wpisz', 'and enter')),
          el('p', 'mono pairCode', view.code.slice(0, 4) + ' ' + view.code.slice(4)),
          el('p', 'muted small', say('Kod działa 5 minut i tylko raz.', 'The code works once, for 5 minutes.')),
        );
        pair.append(image, steps);
        box.append(pair);
      } else box.append(btn('btn', say('Sparuj telefon', 'Pair a phone'), () => this.phone({ op: 'code' })));
      // Notice the new device or the end of the code.
      if (view.code) this.phoneTimer = setTimeout(() => !$('prefs').hidden && this.phone(), 2500);
    }
    for (const d of view.devices) {
      const row = el('div', 'row connectRow'),
        text = el('div');
      text.append(el('b', '', d.name), el('p', 'small muted', say('Ostatnio: ', 'Last seen: ') + ago(d.seen, Date.now())));
      row.append(text, btn('routeAction danger', say('Odłącz', 'Unpair'), () => this.phone({ op: 'remove', id: d.id })));
      box.append(row);
    }
  }

  async friends(data) {
    clearTimeout(this.friendTimer);
    const page = $('friends');
    if (!page.firstChild) page.append(el('h1', '', say('Znajomi', 'Friends')), el('p', 'muted', say('Wczytuję…', 'Loading…')));
    let view;
    try {
      view = await this.api('friends', data);
    } catch (e) {
      this.toast(e.message);
      if (this.view) return this.later();
      view = await this.api('friends');
    }
    // Do not redraw under a field that the person is typing in.
    if (data || !page.contains(document.activeElement) || !/INPUT|SELECT/.test(document.activeElement.tagName)) this.drawFriends(view);
    this.view = view;
    this.later();
  }
  later() {
    this.friendTimer = setTimeout(() => !$('friends').hidden && this.friends(), 15000);
  }
  status(name, seen, now, extra = []) {
    const card = el('div', 'card friend');
    const status = seen?.status;
    const quiet = !!status?.work?.length && now - status.at > silence;
    const live = !!status?.work?.length && !status.off && !quiet;
    const head = el('div', 'row'),
      title = el('div', 'flex');
    title.append(el('span', 'dot ' + (live ? 'working' : '')), el('b', '', name));
    head.append(title, ...extra);
    card.append(head);
    if (seen?.problem) card.append(el('p', 'warn small', tr(seen.problem)));
    if (!status) return card;
    card.append(el('p', 'muted small', status.off
      ? say('Nie udostępnia teraz statusu', 'Not sharing right now')
      : quiet
        ? say('Brak połączenia · ostatnio ', 'Offline · last seen ') + ago(status.at, now)
        : live
          ? say('Agenci pracują', 'Agents at work')
          : say('Nic teraz nie działa · ', 'Nothing running · ') + ago(status.at, now)));
    if (!status.off && !quiet)
      for (const w of status.work) {
        const row = el('div', 'friendWork');
        const about = [w.project, w.title].filter(Boolean).join(' · ') || say('Zadanie bez nazwy', 'Private task');
        row.append(el('p', '', about), el('p', 'muted small', [w.stage && say('Etap: ', 'Stage: ') + w.stage, w.since && say('od ', 'since ') + ago(w.since, now)].filter(Boolean).join(' · ')));
        const agents = el('div', 'flex friendAgents');
        for (const a of w.agents) {
          const chip = el('span', 'flex friendAgent ' + a.state);
          chip.append(this.avatar(a.id), el('span', '', this.who(a.id) + ' · ' + stateNames[a.state]));
          agents.append(chip);
        }
        row.append(agents);
        card.append(row);
      }
    return card;
  }
  drawFriends(view) {
    const page = $('friends');
    page.replaceChildren(el('h1', '', say('Znajomi', 'Friends')));
    if (view.error) page.append(el('p', 'warn small', tr(view.error)));
    const list = el('div', 'friendList');
    for (const f of view.friends)
      list.append(this.status(f.name, f, view.now, view.device ? [] : [
        btn('routeAction danger', say('Usuń', 'Remove'), async () => {
          if (confirm(say('Usunąć znajomego z listy?', 'Remove this friend from the list?'))) await this.friends({ op: 'remove', id: f.id });
        }),
      ]));
    if (!view.friends.length) list.append(el('p', 'muted', say('Nie masz jeszcze znajomych. Wymieńcie się kodami poniżej.', 'No friends yet. Exchange codes below.')));
    page.append(list);
    if (view.device) return;

    const add = el('div', 'card');
    const code = input('', 120, 'LOCH1.…');
    add.append(
      el('h2', '', say('Dodaj znajomego', 'Add a friend')),
      field(say('Kod od znajomego', 'Code from your friend'), code),
      btn('btn', say('Dodaj', 'Add'), async () => {
        await this.friends({ op: 'add', code: code.value });
      }),
    );
    const mine = el('div', 'card');
    mine.append(el('h2', '', say('Co widzą znajomi', 'What friends see')));
    if (!view.sharing) {
      const name = input(view.name, 40, say('np. Szymon', 'e.g. Alex'));
      mine.append(
        el('p', 'muted small', say(
          'Znajomi zobaczą, którzy agenci u Ciebie pracują. Nie zobaczą rozmów ani plików i niczym nie pokierują. Status leci zaszyfrowany przez prywatny gist na Twoim GitHubie i potrzebuje programu GitHub CLI.',
          'Friends see which of your agents are working. They cannot see chats or files, and cannot control anything. The encrypted status goes through a secret gist on your GitHub and needs the GitHub CLI.',
        )),
        field(say('Twoja nazwa', 'Your name'), name),
        btn('primary', say('Włącz udostępnianie', 'Start sharing'), () => this.friends({ op: 'share', name: name.value })),
      );
    } else {
      const own = input(view.code, 200);
      own.readOnly = true;
      own.onfocus = () => own.select();
      const row = el('div', 'flex connectActions');
      row.append(
        btn('btn', say('Kopiuj kod', 'Copy code'), async () => {
          await navigator.clipboard.writeText(view.code);
          this.toast(say('Skopiowano. Wyślij kod tylko znajomemu.', 'Copied. Send the code only to your friend.'));
        }),
        btn('btn', say('Nowy kod', 'New code'), async () => {
          if (confirm(say('Stary kod przestanie działać u wszystkich znajomych. Zmienić?', 'The old code will stop working for all friends. Continue?'))) await this.friends({ op: 'renew' });
        }),
        btn('btn', say('Wyłącz udostępnianie', 'Stop sharing'), () => this.friends({ op: 'hide' })),
      );
      mine.append(field(say('Twój kod. Kto go ma, widzi Twój status.', 'Your code. Anyone who has it can see your status.'), own), row);
    }
    const shared = el('fieldset', 'sharedProjects');
    shared.append(el('legend', '', say('Pokaż nazwę projektu, zadanie i etap', 'Show the project name, task and stage')));
    for (const p of this.meta().projects) {
      const label = el('label', 'flex'),
        box = el('input');
      box.type = 'checkbox';
      box.checked = view.projects.includes(p.id);
      box.onchange = () => {
        const next = new Set(view.projects);
        if (box.checked) next.add(p.id);
        else next.delete(p.id);
        this.friends({ op: 'projects', projects: [...next] });
      };
      label.append(box, el('span', '', p.name));
      shared.append(label);
    }
    shared.append(el('p', 'muted small', say('Przy pozostałych projektach znajomi widzą tylko agentów i ich stan.', 'For other projects friends see only the agents and their state.')));
    mine.append(shared, this.status(view.mine.name || say('Podgląd', 'Preview'), { status: { ...view.mine, at: view.now } }, view.now));
    page.append(add, mine);
  }
}
