// Voice: the person says the goal, LOCH reads results and questions aloud.
// Speech never approves a CLI permission. Those stay with a deliberate click.
const { t: tr, lang } = window.I18N;
const pl = lang !== 'en';
const say = (polish, english) => (pl ? polish : english);
const $ = (id) => document.getElementById(id);
const locale = pl ? 'pl-PL' : 'en-US';
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

const plain = (text) => text.toLowerCase().replace(/[.,!?…]/g, '').trim();
const submit = /^(?:start|uruchom|wyślij|zaczynajcie|jedziemy|działajcie|send|go|begin)$/;
const reset = /^(?:wyczyść|od nowa|clear|start over)$/;
const quiet = /^(?:cisza|koniec|przestań|quiet|stop listening)$/;

// A short utterance on its own is a command. Inside a longer sentence it is part of the message.
export function command(text) {
  const words = plain(text);
  return submit.test(words) ? 'submit' : reset.test(words) ? 'reset' : quiet.test(words) ? 'quiet' : '';
}

// Two sentences are enough to follow the work. Paths, code and links are useless when spoken.
export function spoken(text, limit = 280) {
  const clean = String(text || '')
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/(?:[A-Za-z]:)?[\\/]?(?:[\w.-]+[\\/])+[\w.-]*/g, ' ')
    .replace(/[`*_#>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const short = clean.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
  return short.length > limit ? short.slice(0, limit).replace(/\s\S*$/, '') + '…' : short;
}

// What changed between two readings of the same session, in the order a person needs it.
export function news(before, now, who) {
  if (!before) return [];
  const said = [];
  const last = now.last;
  if (last && last.agent !== 'user' && JSON.stringify(last) !== JSON.stringify(before.last)) {
    const [head, ...rest] = String(last.body || '').split('\n');
    const text = rest.length ? head.replace(/: passed$/, '') + '. ' + spoken(rest.join(' ')) : spoken(head);
    if (text) said.push({ text: who(last.agent) + '. ' + text });
  }
  const graph = now.graph,
    old = before.graph;
  if (graph && graph.round > (old?.round || 1)) said.push({ text: say('Zaczyna się runda ', 'Starting round ') + graph.round + '.' });
  if (graph?.status === 'paused' && old?.status !== 'paused')
    said.push({ urgent: true, ask: true, text: say('Zespół zatrzymał się i czeka na Ciebie.', 'The team stopped and is waiting for you.') });
  const gate = graph?.stages.find((s) => s.state === 'human');
  if (gate && old?.stages.find((s) => s.id === gate.id)?.state !== 'human')
    said.push({ urgent: true, text: say('Potrzebna Twoja zgoda: ', 'Your approval is needed: ') + gate.title + '.' });
  if (graph?.status === 'done' && old?.status !== 'done')
    said.push({ urgent: true, text: graph.goal ? say('Cel osiągnięty. Zespół skończył pracę.', 'Goal reached. The team has finished.') : say('Zespół skończył pracę.', 'The team has finished.') });
  for (const m of now.members || [])
    if (m.decision && !before.members?.find((o) => o.id === m.id)?.decision)
      said.push({ urgent: true, text: who(m.id) + say(' prosi o zgodę. Sprawdź polecenie na ekranie.', ' asks for permission. Check the command on the screen.') });
  return said;
}

export class Voice {
  #seen = new Map();
  #queue = [];
  #speaking = false;
  #listening = null;
  #wanted = false;
  // app: room(), who(id), launch(text), send(text), toast(text)
  constructor(app) {
    Object.assign(this, app);
    this.box = $('voicePanel');
    this.text = $('voiceText');
    $('voice').onclick = () => this.toggle();
    $('voiceClose').onclick = () => this.toggle(false);
    $('voiceTalk').onclick = () => (this.#wanted ? this.stop() : this.listen());
    $('voiceSend').onclick = () => this.submit();
    $('voiceRead').checked = localStorage.lochRead !== '0';
    $('voiceFree').checked = localStorage.lochFree === '1';
    $('voiceRead').onchange = () => {
      localStorage.lochRead = $('voiceRead').checked ? '1' : '0';
      if (!$('voiceRead').checked) this.hush();
    };
    $('voiceFree').onchange = () => (localStorage.lochFree = $('voiceFree').checked ? '1' : '0');
    this.text.oninput = () => this.draw();
    this.able = !!Recognition && window.isSecureContext;
    this.draw();
  }
  get open() {
    return !this.box.hidden;
  }
  toggle(show = !this.open) {
    this.box.hidden = !show;
    $('voice').setAttribute('aria-pressed', String(show));
    if (!show) {
      this.stop();
      this.hush();
      return;
    }
    this.draw();
    if (this.able) $('voiceTalk').focus();
    else this.text.focus();
  }
  draw(note = '') {
    const room = this.room();
    $('voiceTalk').hidden = !this.able;
    $('voiceTalk').setAttribute('aria-pressed', String(this.#wanted));
    $('voiceTalk').querySelector('span').textContent = this.#wanted ? say('Słucham. Zatrzymaj', 'Listening. Stop') : say('Mów', 'Speak');
    $('voiceSend').textContent = room ? say('Wyślij do zespołu', 'Send to the team') : say('Uruchom autopilota', 'Start the autopilot');
    $('voiceSend').disabled = !this.text.value.trim() || !!this.sending;
    this.text.placeholder = room
      ? say('Powiedz zespołowi, co zmienić.', 'Tell the team what to change.')
      : say('Powiedz, co ma powstać.', 'Say what you want built.');
    $('voiceFree').parentElement.hidden = !this.able;
    $('voiceNote').textContent =
      note ||
      (!this.able
        ? window.isSecureContext
          ? say('Ta przeglądarka nie rozpoznaje mowy. Użyj Chrome lub Edge albo wpisz tekst.', 'This browser cannot recognise speech. Use Chrome or Edge, or type.')
          : say('Na telefonie dotknij pola i użyj mikrofonu na klawiaturze. LOCH przeczyta odpowiedzi.', 'On the phone, tap the field and use the microphone on the keyboard. LOCH reads the answers.')
        : room
          ? say('Powiedz „wyślij”, żeby przekazać wiadomość.', 'Say "send" to pass the message on.')
          : say('Powiedz „start”, żeby uruchomić zespół.', 'Say "start" to run the team.'));
  }

  // Speech stays on the computer when the browser has the language pack. Otherwise ask first.
  async source() {
    if (this.local !== undefined) return true;
    let state = 'unavailable';
    try {
      const options = { langs: [locale], processLocally: true };
      state = (await Recognition.available?.(options)) || state;
      if (state === 'downloadable' || state === 'downloading') {
        this.draw(say('Pobieram model mowy do przeglądarki…', 'Downloading the speech model to the browser…'));
        state = (await Recognition.install(options)) ? 'available' : 'unavailable';
      }
    } catch {
      state = 'unavailable';
    }
    if (state !== 'available' && localStorage.lochSpeech !== 'browser') {
      if (
        !confirm(
          say(
            'Ta przeglądarka nie ma lokalnego modelu dla tego języka. Nagranie głosu może trafić do usługi rozpoznawania mowy producenta przeglądarki. Włączyć mikrofon?',
            'This browser has no local model for this language. Your voice may be sent to the speech service of the browser vendor. Turn on the microphone?',
          ),
        )
      )
        return false;
      localStorage.lochSpeech = 'browser';
    }
    this.local = state === 'available';
    return true;
  }
  async listen() {
    if (!this.able || this.#wanted) return;
    this.hush();
    this.#wanted = true;
    if (!(await this.source())) this.#wanted = false;
    this.draw();
    if (this.#wanted) this.#record();
  }
  #record() {
    if (this.#listening || !this.#wanted || !this.open) return;
    const r = new Recognition();
    r.lang = locale;
    r.continuous = true;
    r.interimResults = true;
    if (this.local) r.processLocally = true;
    r.onresult = (event) => {
      let draft = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const heard = event.results[i][0].transcript.trim();
        if (event.results[i].isFinal) this.heard(heard);
        else draft += ' ' + heard;
      }
      if (this.#wanted && draft) $('voiceNote').textContent = draft.trim();
    };
    r.onerror = (event) => {
      if (['no-speech', 'aborted'].includes(event.error)) return;
      this.stop();
      this.draw(
        ['not-allowed', 'service-not-allowed'].includes(event.error)
          ? say('Przeglądarka zablokowała mikrofon. Zezwól na niego przy pasku adresu.', 'The browser blocked the microphone. Allow it next to the address bar.')
          : event.error === 'network'
            ? say('Usługa rozpoznawania mowy nie odpowiada.', 'The speech service does not respond.')
            : say('Nie udało się rozpoznać mowy. Spróbuj ponownie.', 'Speech was not recognised. Try again.'),
      );
    };
    // Browsers end a long recording by themselves. Continue until the person stops it.
    r.onend = () => {
      if (this.#listening !== r) return;
      this.#listening = null;
      if (this.#wanted) setTimeout(() => this.#record(), 250);
    };
    this.#listening = r;
    try {
      r.start();
    } catch {
      this.stop();
    }
  }
  stop() {
    this.#wanted = false;
    const r = this.#listening;
    this.#listening = null;
    r?.abort();
    this.draw();
  }
  heard(text) {
    if (!text) return;
    const order = command(text);
    if (order === 'quiet') return this.stop();
    if (order === 'reset') this.text.value = '';
    else if (order === 'submit') return this.submit();
    else this.text.value = (this.text.value.trim() + ' ' + text).trim().slice(0, this.text.maxLength);
    this.draw();
  }
  async submit() {
    const text = this.text.value.trim();
    if (!text || this.sending) return;
    this.stop();
    this.sending = true;
    this.draw();
    try {
      const room = this.room();
      await (room ? this.send(text) : this.launch(text));
      this.text.value = '';
      this.speak(room ? say('Przekazane.', 'Passed on.') : say('Zespół zaczyna. Będę mówić, co ustalili.', 'The team is starting. I will tell you what they decide.'));
    } catch (error) {
      this.toast(tr(error.message));
    } finally {
      this.sending = false;
      this.draw();
    }
  }

  // Called with every room list. Only the open session is read, and only what is new.
  observe(rooms) {
    const id = this.room()?.id;
    const now = rooms.find((r) => r.id === id);
    if (!now) return;
    const before = this.#seen.get(id);
    this.#seen.set(id, structuredClone({ last: now.last, graph: now.graph, members: now.members?.map((m) => ({ id: m.id, decision: !!m.decision })) }));
    if (!this.open || !$('voiceRead').checked) return;
    for (const item of news(before, now, this.who)) this.speak(item.text, item);
  }
  speak(text, { urgent = false, ask = false } = {}) {
    if (!('speechSynthesis' in window) || !$('voiceRead').checked || !this.open) return;
    // A question goes first. Old status lines are dropped when the team is faster than the voice.
    if (urgent) this.#queue = this.#queue.filter((q) => q.urgent);
    else if (this.#queue.length > 2) this.#queue.shift();
    this.#queue.push({ text, urgent, ask });
    this.#next();
  }
  #next() {
    if (this.#speaking || !this.#queue.length) return;
    const { text, ask } = this.#queue.shift();
    const u = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').startsWith(locale.slice(0, 2)));
    u.lang = locale;
    u.voice = voices.find((v) => v.localService) || voices[0] || null;
    // The microphone would hear LOCH itself.
    const resume = this.#wanted;
    this.#listening?.abort();
    this.#listening = null;
    this.#speaking = true;
    $('voicePanel').classList.add('speaking');
    u.onend = u.onerror = () => {
      if (!this.#speaking) return;
      this.#speaking = false;
      $('voicePanel').classList.remove('speaking');
      if (this.#queue.length) return this.#next();
      if (resume && this.#wanted) this.#record();
      else if (ask && $('voiceFree').checked && this.local !== undefined) this.listen();
    };
    speechSynthesis.speak(u);
  }
  hush() {
    this.#queue = [];
    this.#speaking = false;
    this.box.classList.remove('speaking');
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
}
