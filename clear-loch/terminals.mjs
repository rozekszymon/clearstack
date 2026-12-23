import pty from 'node-pty';
import headless from '@xterm/headless';
import { randomUUID } from 'node:crypto';
import {
  readDecision,
  choiceStep,
  answerDecision,
  samePrompt,
  readUsage,
  sampleActivity,
  promptDraft,
  awaitEcho,
  queueState,
} from './public/flow.js';

const HISTORY_BYTES = 2 * 1024 * 1024;
const MAX_CHUNKS = 8192;
const MAX_INPUT_BYTES = 1024 * 1024;

function dimensions(cols, rows) {
  if (
    !Number.isInteger(cols) ||
    cols < 2 ||
    cols > 500 ||
    !Number.isInteger(rows) ||
    rows < 2 ||
    rows > 200
  ) {
    throw new RangeError('Nieprawidłowy rozmiar terminala.');
  }
}

export class TerminalSession {
  #process;
  #screen;
  #notify;
  #check;
  #chunks = [];
  #size = 0;
  #seq = 0;
  #reason = '';
  #decision = null;
  #answered = null;
  #answering = false;
  #pendingMessage = null;
  #inputEpoch = 0;
  #applied = 0;
  #usage = null;
  #usageSeq = 0;
  #sample = { activity: { changedAt: Date.now(), signal: null } };
  #activitySeq = 0;
  #exitCode = null;
  #cols;
  #rows;
  #stopping = false;

  constructor({ command, args = [], env = {}, cwd, cols = 100, rows = 30, onChange = () => {} }) {
    dimensions(cols, rows);
    if (
      typeof command !== 'string' ||
      !command.trim() ||
      !Array.isArray(args) ||
      args.some((arg) => typeof arg !== 'string')
    )
      throw new TypeError('Brak programu lub błędne argumenty.');
    this.#cols = cols;
    this.#rows = rows;
    this.#notify = onChange;
    // Keep CLI security prompts and authentication intact. No shell or synthetic input.
    this.#process = pty.spawn(command, args, {
      cwd: cwd ?? process.cwd(),
      cols,
      rows,
      name: 'xterm-256color',
      useConptyDll: process.platform === 'win32',
      env: Object.fromEntries(
        Object.entries({ ...process.env, ...env, TERM: 'xterm-256color' }).filter(([, v]) => v !== undefined),
      ),
    });
    this.#screen = new headless.Terminal({ cols, rows, allowProposedApi: true, scrollback: 0 });
    // Let background CLIs query the cursor or terminal type while no view is focused.
    // Only device responses are accepted here. No keys, text or clipboard escapes.
    this.#screen.onData((reply) => {
      if (this.#exitCode === null && !this.#stopping &&
          /^\x1b\[(?:[0-9]{1,4};[0-9]{1,4}R|[?>][0-9;]{1,50}c|0n)$/.test(reply))
        this.#process.write(reply); // Device replies are not edits to the prompt.
    });
    this.#process.onData((data) => this.#record(data));
    this.#process.onExit(({ exitCode }) => {
      clearTimeout(this.#check);
      this.#exitCode = exitCode ?? -1;
      this.#reason = '';
      this.#decision = null;
      const finish = () => {
        this.#updateUsage();
        this.#screen.dispose();
      };
      // Short-lived CLIs can print their final usage just before the exit event.
      if (this.#applied === this.#seq) finish();
      else this.#screen.write('', finish);
      // node-pty 1.1.0 only frees the Windows ConPTY worker on kill(). On normal
      // exit, dispose the leftover handles without killing a potentially reused PID.
      if (process.platform === 'win32') {
        this.#process._agent?._conoutSocketWorker?.dispose?.();
        this.#process._agent?.inSocket?.destroy?.();
      }
      this.#notify();
    });
  }

  #record(data) {
    const bytes = Buffer.byteLength(data);
    this.#chunks.push({ data, bytes });
    this.#size += bytes;
    this.#seq++;
    while (this.#size > HISTORY_BYTES || this.#chunks.length > MAX_CHUNKS) {
      this.#size -= this.#chunks.shift().bytes;
    }
    const seq = this.#seq;
    if (this.#exitCode === null)
      this.#screen.write(data, () => {
        this.#applied = seq;
        this.#schedule();
      });
  }

  #updateUsage() {
    if (this.#usageSeq === this.#applied) return;
    this.#usageSeq = this.#applied;
    this.#usage = readUsage(this.#screen) ?? this.#usage;
  }

  #updateActivity(decision) {
    // Resizing alone can truncate a line in xterm. Keep its original summary.
    if (this.#activitySeq === this.#applied) return;
    this.#activitySeq = this.#applied;
    this.#sample = sampleActivity(this.#screen, this.#sample, decision);
  }

  #schedule() {
    if (this.#check || this.#exitCode !== null) return;
    this.#check = setTimeout(() => {
      this.#check = null;
      this.#updateUsage();
      if (this.#answering || this.#exitCode !== null) return;
      const next = readDecision(this.#screen);
      // Even if a second tab resolves this prompt before the delay ends,
      // the paste was interrupted and must not be submitted automatically.
      if (next && this.#pendingMessage) this.#pendingMessage.interrupted = true;
      this.#updateActivity(next);
      if (!next || !samePrompt(next, this.#answered)) this.#answered = null;
      if (
        this.#answered ||
        (!next && !this.#decision) ||
        (samePrompt(next, this.#decision) && this.#decision.focus === next.focus)
      )
        return;
      this.#decision = next && { ...next, id: randomUUID() };
      this.#reason = next
        ? [next.question, ...next.options.map((o) => o.label)].join('\n').slice(0, 320)
        : '';
      this.#notify();
    }, 60);
  }

  summary() {
    return {
      state: this.#exitCode !== null ? 'exited' : this.#reason ? 'waiting' : 'running',
      reason: this.#reason,
      decision: this.#decision,
      activity: this.#decision || this.#exitCode !== null ? null : this.#sample.activity,
      usage: this.#usage,
      exitCode: this.#exitCode,
      cols: this.#cols,
      rows: this.#rows,
      seq: this.#seq,
    };
  }

  // Each browser keeps its own cursor. Old cursors get a bounded replay.
  read(after = 0) {
    const base = this.#seq - this.#chunks.length;
    const reset = !Number.isSafeInteger(after) || after < base || after > this.#seq;
    const data = this.#chunks
      .slice(reset ? 0 : after - base)
      .map((c) => c.data)
      .join('');
    return { seq: this.#seq, data, reset };
  }

  async answer(id, index) {
    const prompt = this.#decision,
      epoch = this.#inputEpoch;
    if (!prompt || prompt.id !== id || this.#answering || this.#stopping || this.#exitCode !== null)
      throw new RangeError('Pytanie wygasło lub już rozstrzygnięte.');
    choiceStep(prompt, index);
    this.#answering = true;
    const screen = () =>
      this.#exitCode === null && !this.#stopping && this.#inputEpoch === epoch && this.#applied === this.#seq
        ? readDecision(this.#screen)
        : null;
    // A redraw can arrive just as the decision is polled. Wait for the queued
    // screen update, then revalidate the prompt and focus before every key.
    const readScreen = async () => {
      if (this.#exitCode === null && !this.#stopping && this.#applied !== this.#seq) {
        await new Promise((resolve) => {
          const timeout = setTimeout(resolve, 120);
          this.#screen.write('', () => {
            clearTimeout(timeout);
            resolve();
          });
        });
      }
      return screen();
    };
    try {
      await answerDecision(prompt, index, readScreen, (data, snapshot) => {
        const now = screen();
        if (!samePrompt(snapshot, now) || now.focus !== snapshot.focus) return false;
        this.#process.write(data);
        return true;
      });
      this.#answered = prompt;
      this.#decision = null;
      this.#reason = '';
      this.#notify();
      return true;
    } finally {
      this.#answering = false;
      this.#schedule();
    }
  }
  #canType() {
    return this.#exitCode === null && !this.#stopping && !this.#answering && this.#applied === this.#seq;
  }
  message(text, queued = false) {
    if (
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 4000 ||
      /[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(text)
    )
      throw new RangeError('Sprawdź treść wiadomości.');
    if (this.#pendingMessage || !this.#canType())
      throw new RangeError('Zmienił się stan agenta. Sprawdź terminal.');
    if (this.#decision || readDecision(this.#screen))
      throw new RangeError('Najpierw odpowiedz na pytanie agenta.');
    const draft = promptDraft(this.#screen);
    if (draft) throw new RangeError('W terminalu jest już szkic. Sprawdź go przed wysłaniem.');
    if (
      queued &&
      queueState({ state: 'running', activity: sampleActivity(this.#screen).activity }) !== 'ready'
    )
      return false;
    const body = text.trim();
    const data =
      this.#screen.modes.bracketedPasteMode && !body.startsWith('/')
        ? '\x1b[200~' + body + '\x1b[201~'
        : body.replace(/\n+/g, ' ');
    return this.#submitMessage(data, body, draft !== null);
  }
  async #submitMessage(data, body, knownPrompt) {
    const epoch = this.#inputEpoch + 1;
    this.#pendingMessage = { interrupted: false };
    try {
      if (!this.write(data)) return false;
      // Codex and Claude can treat an Enter in the paste burst as another
      // newline. Send it once, separately, only if the same draft is ready.
      return await awaitEcho(body, knownPrompt, () => {
        if (this.#pendingMessage.interrupted || this.#inputEpoch !== epoch ||
            this.#exitCode !== null || this.#stopping || this.#answering ||
            this.#decision || readDecision(this.#screen)) return null;
        if (this.#applied !== this.#seq) return { redrawing: true };
        return { draft: promptDraft(this.#screen) };
      }, () => this.#canType() && this.#inputEpoch === epoch && this.write('\r'));
    } finally {
      this.#pendingMessage = null;
    }
  }
  write(data) {
    if (typeof data !== 'string' || Buffer.byteLength(data) > MAX_INPUT_BYTES) {
      throw new RangeError('Nieprawidłowe dane wejściowe terminala.');
    }
    if (this.#exitCode !== null || this.#stopping) return false;
    this.#inputEpoch++;
    if (this.#decision) {
      this.#decision = null;
      this.#reason = '';
      this.#schedule();
    }
    this.#process.write(data);
    return true;
  }

  resize(cols, rows) {
    dimensions(cols, rows);
    if (this.#exitCode !== null || this.#stopping) return false;
    if (this.#cols === cols && this.#rows === rows) return true;
    this.#process.resize(cols, rows);
    this.#screen.resize(cols, rows);
    this.#cols = cols;
    this.#rows = rows;
    this.#schedule();
    return true;
  }

  stop() {
    if (this.#exitCode !== null || this.#stopping) return false;
    this.#process.kill();
    this.#stopping = true;
    return true;
  }
}
