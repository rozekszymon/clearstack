'use strict';
// Shared by the server's headless terminal and by dashboards attached to an
// already running v0.1 server. Only the current screen is eligible for a reply.
function visibleLines(terminal, latest = false) {
  const b = terminal.buffer.active,
    start = latest ? (b.baseY ?? b.viewportY) : b.viewportY,
    lines = [];
  for (let i = 0; i < terminal.rows; i++) {
    const row = b.getLine(start + i);
    if (!row) continue;
    const line = row.translateToString(true);
    if (row.isWrapped && lines.length) lines[lines.length - 1] += line;
    else lines.push(line);
  }
  return lines
    .map((line) =>
      line
        .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
        .replace(/^[│┃║\s]+|[│┃║\s]+$/gu, '')
        .replace(/\s+/g, ' '),
    )
    .filter((line) => line && !/^[─━═╭╮╰╯┌┐└┘├┤┬┴┼\s]+$/u.test(line))
    .slice(-65);
}
const QUESTION =
  /^(?:(?:would|do|can|will) you (?:like|want|trust|allow|approve|authorize|permit|accept|confirm)|allow (?:execution|this|access|edits?|writing|reading|command)|trust (?:this|the)|(?:permission|approval|action|confirmation) (?:required|requested)|(?:approve|grant access|continue|proceed)\?|(?:czy )?(?:chcesz|ufasz|pozwalasz|zezwalasz|zgadzasz się|zatwierdzasz|zezwolić|pozwolić|kontynuować|zaufać|potwierdzić)|wymagana (?:zgoda|decyzja|akcja))/iu;
const SHORT =
  /[([]\s*(y(?:es)?|t(?:ak)?|n(?:o|ie)?)\s*[/|,]\s*(n(?:o|ie)?|y(?:es)?|t(?:ak)?)\s*[)\]]\s*[:?]?\s*$/i;
const HINT =
  /(?:enter|return|↵)\s*(?:to |· |: )?(?:confirm|select|accept|submit|continue|zatwierdź|potwierdź|wybierz)/iu;
const FOCUS = /^[❯›>➜▶●◉→]/u;
const ANSWER =
  /^(?:yes|no|tak|nie|allow|approve|reject|deny|cancel|accept|continue|decline|anuluj|zezwól|odmów|odrzuć|pozwól|trust|always allow|don't allow|just once)(?:[,.!\s(:]|$)/iu;
const DENY = /^(?:no|nie|reject|deny|cancel|decline|anuluj|odmów|odrzuć|don't allow)(?:[,.!\s(:]|$)/iu;
const SESSION = /\bsession\b|\bsesj(?:a|i|ę)|do końca sesji/iu;
const WIDE =
  /always|permanently|don['’]t ask|do not ask|remember|for (?:the |this )?(?:project|folder)|trust|allow all|for all|from now on|nie pytaj|zawsze|na stałe|zaufaj|wszystk/iu;
const ACTIVE_INPUT =
  /^(?:[>❯›]\s*(?:auto mode|ask mode|edit mode|plan mode|type |enter |$)|(?:[●•]\s*)?(?:ran \d+ commands?|explored \d+ files?|thought for|running command|working…)|.*(?:esc to interrupt|esc to cancel.+gemini|shift\+tab to cycle))/i;
const OPTION = /^(?:([❯›>➜▶●◉○→])\s*)?(?:(\d{1,2})[.)]\s*|(\[[ x✓]\])\s*)?(.+)$/u;
function optionAt(text, i) {
  const [, bullet, n, check, label] = text.match(OPTION) || [];
  // A Gemini activity bullet is never evidence of a choice on its own.
  if (!label || (!n && !check && (!bullet || !ANSWER.test(label)))) return null;
  return { i, label, number: n ? Number(n) : null, active: !!bullet && bullet !== '○', check: !!check };
}
function option(label, question) {
  if (DENY.test(label)) return { label, intent: 'deny' };
  if (SESSION.test(label)) return { label, intent: 'persistent', scope: 'session' };
  if (WIDE.test(label) || /trust|zaufać|ufasz/i.test(question))
    return { label, intent: 'persistent', scope: 'rule' };
  if (ANSWER.test(label)) {
    if (SESSION.test(question)) return { label, intent: 'persistent', scope: 'session' };
    if (WIDE.test(question)) return { label, intent: 'persistent', scope: 'rule' };
    return { label, intent: 'allow', scope: 'once' };
  }
  return { label, intent: 'other' };
}
export function readDecision(terminal) {
  return decisionIn(visibleLines(terminal));
}
function decisionIn(lines) {
  const last = lines.at(-1);
  if (!last) return null;
  const binary = last.match(SHORT);
  if (
    binary &&
    !FOCUS.test(last) &&
    binary[1][0].toLowerCase() !== binary[2][0].toLowerCase() &&
    /n/i.test(binary[1][0] + binary[2][0])
  ) {
    const polish = /t/i.test(binary[1] + binary[2]);
    return {
      kind: 'binary',
      question: last,
      detail: lines.slice(-5, -1).join('\n'),
      focus: -1,
      affirmative: polish ? 't' : 'y',
      options: [option(polish ? 'Tak' : 'Yes', last), option(polish ? 'Nie' : 'No', last)],
    };
  }
  const candidates = lines.map(optionAt).filter(Boolean);
  const end = candidates.at(-1)?.i ?? -1;
  const hint = lines.findLastIndex((l) => HINT.test(l));
  const tail = lines.slice(end + 1);
  if (end >= 0 && tail.length <= 3 && !tail.some((l) => ACTIVE_INPUT.test(l) || FOCUS.test(l))) {
    const items = [candidates.at(-1)];
    for (let i = candidates.length - 2; i >= 0 && items.length < 10; i--) {
      const c = candidates[i],
        next = items[0];
      if (
        next.i - c.i > 3 ||
        (next.number !== null && c.number !== next.number - 1) ||
        (next.number === null && c.number !== null)
      )
        break;
      items.unshift(c);
    }
    const first = items[0].i;
    const prefix = lines.slice(0, first);
    const explicitQuestion = prefix.findLastIndex((l) => QUESTION.test(l));
    const q =
      explicitQuestion >= 0
        ? explicitQuestion
        : prefix.findLastIndex((l) => !FOCUS.test(l) && l.endsWith('?'));
    const focus = items.findIndex((i) => i.active);
    const answers = items.filter((c) => ANSWER.test(c.label)).length;
    const numbered = items.every((c, i) => c.number === i + 1);
    const explicit =
      hint >= end || tail.some((l) => /esc(?:ape)? (?:to )?(?:cancel|reject|decline|anuluj|odrzuć)/i.test(l));
    const actionable =
      items.length >= 2 &&
      ((answers >= 2 && (focus >= 0 || q !== -1 || hint >= end)) ||
        (numbered && focus >= 0 && (hint >= end || q !== -1)));
    if (actionable && !prefix.slice(q + 1).some((l) => /^>\s*(?:auto|plan) mode/i.test(l))) {
      const question = q !== -1 ? lines[q] : '';
      const previous = /^(?:Do you want to (?:proceed|allow|continue)|Allow this|Continue|Proceed)\b/i.test(
        question,
      )
        ? 10
        : 0;
      const detail = prefix
        .slice(Math.max(0, q >= 0 ? q - previous : first - 10))
        .filter((l) => l !== question)
        .join('\n');
      const options = items.map((c, i) => {
        const label = lines.slice(c.i + 1, items[i + 1]?.i ?? end + 1).reduce((a, b) => a + ' ' + b, c.label);
        return option(label, question);
      });
      const safeFocus =
        focus >= 0 &&
        items.filter((c) => c.active).length === 1 &&
        !items.some((c) => c.check) &&
        (numbered || explicit) &&
        items.every((c) => c.number !== 0);
      return { kind: safeFocus ? 'menu' : 'manual', question, detail, focus, options };
    }
  }
  if (QUESTION.test(last) && last.endsWith('?') && !FOCUS.test(last)) {
    return { kind: 'manual', question: last, detail: lines.slice(-6, -1).join('\n'), focus: -1, options: [] };
  }
  return null;
}
export function samePrompt(a, b) {
  return (
    !!a &&
    !!b &&
    a.kind === b.kind &&
    a.question === b.question &&
    a.detail === b.detail &&
    JSON.stringify(a.options) === JSON.stringify(b.options)
  );
}
export function choiceStep(prompt, index) {
  if (
    !prompt ||
    prompt.kind === 'manual' ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= prompt.options.length
  )
    throw new RangeError('Opcja jest niedostępna.');
  if (prompt.kind === 'binary') return { data: (index === 0 ? prompt.affirmative : 'n') + '\r', final: true };
  if (prompt.focus === index) return { data: '\r', final: true };
  if (prompt.options[index].intent === 'deny' && /\(esc\)\s*$/i.test(prompt.options[index].label))
    return { data: '\x1b', final: true };
  return { data: index > prompt.focus ? '\x1b[B' : '\x1b[A', final: false };
}
// A single click can navigate several choices. Never send Enter on a timer.
// Verify the precise question, command and selection again after every key.
export async function answerDecision(prompt, index, read, write) {
  let focus = prompt.focus;
  for (let step = 0; step < prompt.options.length; step++) {
    const snapshot = await read();
    if (!samePrompt(snapshot, prompt) || snapshot.focus !== focus) break;
    const key = choiceStep(snapshot, index);
    if (!(await write(key.data, snapshot))) break;
    if (key.final) return true;
    const expected = focus + Math.sign(index - focus);
    for (let i = 0; i < 16; i++) {
      await new Promise((resolve) => setTimeout(resolve, 45));
      const next = await read();
      if (!samePrompt(next, prompt)) break;
      if (next.focus === expected) {
        focus = expected;
        break;
      }
      if (next.focus !== focus) break;
    }
    if (focus !== expected) break;
  }
  throw new RangeError('Pytanie lub wybór zmieniły się. Sprawdź aktualne opcje.');
}

// Terminal counters are optional snapshots. Never add unlike quantities or infer a
// token count from a context percentage. Use the newest visible counter of each kind.
const QUANTITY = String.raw`(?:\d{1,8}(?:[.,]\d{1,3})?[km]|\d{1,3}(?:[ ,]\d{3}){1,4}|\d{1,15})`;
const TOTAL = new RegExp(
  '^(?:token usage\\s*:\\s*total\\s*=|total tokens(?: used)?\\s*[:=]|tokens used\\s*[:=])\\s*(' +
    QUANTITY +
    ')(?:\\s+tokens?)?(?:\\s+input=[\\d,]+.*)?$',
  'i',
);
const COUNTER = new RegExp('^(↓|↑)?\\s*(' + QUANTITY + ')\\s+tokens?$', 'i');
const CONTEXT = new RegExp(
  '^context(?: window)?\\s*:\\s*(\\d{1,3}(?:\\.\\d+)?)% left(?: \\((' +
    QUANTITY +
    ')(?: tokens?)? used / ' +
    QUANTITY +
    '(?: tokens?)?\\))?$',
  'i',
);
function tokenCount(raw) {
  const suffix = raw.slice(-1).toLowerCase();
  if (suffix === 'k' || suffix === 'm') {
    return Math.round(Number(raw.slice(0, -1).replace(',', '.')) * (suffix === 'k' ? 1000 : 1000000));
  }
  return Number(raw.replace(/[ ,]/g, ''));
}

export function readUsage(terminal) {
  let tokens = null,
    remaining = null,
    kind = 'context';
  for (const line of visibleLines(terminal).reverse()) {
    if (line.length > 512 || /^[>$❯›#]/.test(line)) continue;
    const context = line.match(CONTEXT);
    if (remaining === null) {
      const percent =
        context ||
        line.match(
          /(?:^|[·│|•] |(?:^| )(?:gemini|gpt|codex)[\w.-]* |^.*\? for shortcuts )\(?(\d{1,3}(?:\.\d+)?)% context (?:left|remaining)\)?(?:$| [·│|•] )/i,
        );
      if (percent && Number(percent[1]) <= 100) {
        remaining = Number(percent[1]);
        if (context?.[2] && tokens === null) tokens = tokenCount(context[2]);
      }
    }
    if (tokens === null) {
      const total = line.match(TOTAL);
      if (total) {
        tokens = tokenCount(total[1]);
        kind = 'total';
      } else {
        // Require a recognizable activity indicator before accepting an embedded count.
        const activity = line.match(/^[✶✻✢✳✽✷✴✹✺✸✦✧✼✵✱*●•⏺⠁-⣿]\s*[^()]{1,90}(?:…|\.{3})\s*\(([^()]+)\)$/u);
        const counter = (activity ? activity[1].split(/\s*[·•]\s*/) : [line])
          .map((part) => part.match(COUNTER))
          .find(Boolean);
        if (counter) {
          tokens = tokenCount(counter[2]);
          kind = counter[1] === '↓' ? 'output' : activity ? 'turn' : 'reported';
        }
      }
    }
    if (tokens !== null && remaining !== null) break;
  }
  return tokens === null && remaining === null ? null : { tokens, kind, remaining };
}

// Passive hints only. Use the live end of the terminal even if the user
// scrolls up. Never treat a hint as a decision or a reason to write to a CLI.
const CLI_FOOTER =
  /^(?:[>❯›]\s*(?:$|ask codex\b|type your message\b|(?:auto|ask|edit|plan) mode\b)|[⏵▶]+\s*.+shift\+tab|(?:\?|shift\+\?) for shortcuts|esc to cancel\s+.*gemini|(?:gpt-|gemini-)\S+ .*·|\d+% context (?:left|remaining))/iu;
const WORKING =
  /^(?:[•◦●⠁-⣿]\s*)?(?:working|thinking|running|generating|reasoning|processing|analysing|analyzing|pracuję|myślę)(?:…|\.{3}|\s*\(\d+.*(?:esc to (?:interrupt|cancel)|timeout))/iu;
// Codex also renders a changing task title, followed by tips and the editor.
// Only the bullet + elapsed time + interrupt hint is a heartbeat.
const TASK_STEP =
  /^[•◦●⠁-⣿]\s*([^()]{2,130}?)\s*\((?:\d+[hms]\s*){1,3}[•·]\s*esc to (?:interrupt|cancel)\)$/iu;
const SPINNER =
  /^[✶✻✢✳✽✷✴✹✺✸✦✧✼✵✱*⠁-⣿]\s*[^()]{1,90}(?:…|\.{3})\s*\(\d+.*(?:tokens|esc to interrupt|[smh]\))/iu;
const QUOTA =
  /^(?:individual quota (?:reached|exceeded)|(?:you(?:'ve| have) )?(?:hit|reached|exceeded) (?:your |the )?(?:usage |individual |rate )?limit|(?:osiągnięto|przekroczono|wyczerpano) (?:indywidualny |dzienny )?limit|(?:indywidualny |dzienny )?limit (?:indywidualny )?(?:został )?(?:osiągnięty|wyczerpany|przekroczony))(?:[.!:\s]|$)/iu;
const RESET =
  /(?:resets? in|reset za|odnowienie za|(?:limit )?odnowi się za)\s+((?:\d{1,4}\s*(?:godz|min|sek|[dhgms])\s*){1,4})(?=[.! ,]|$)/iu;
const TAGS = [
  ['done', /^(?:praca zakończona|task complete)\s*:\s*/iu],
  ['review', /^(?:do oceny|ready for review)\s*:\s*/iu],
  ['question', /^(?:potrzebuję (?:twojej )?decyzji|i need your decision)\s*:\s*/iu],
  ['blocked', /^(?:blokada|blocked)\s*:\s*/iu],
];
const REVIEW = [
  /^ocen[ęy] (?:zostawiam|zostawił[ae]m|pozostawiam) (?:tobie|ci)\b/iu,
  /^(?:proszę o |czekam na )(?:twoją )?(?:ocenę|akceptację|opinię)/iu,
  /^(?:oceń|zaakceptuj) (?:proszę |teraz |wersj|wynik|wariant|zmian)/iu,
  /^(?:(?:podgląd|porównanie|zmiany|wersja|wynik|materiał|efekty) (?:[a-z] )?(?:(?:jest|są) )?)?gotow[aye] do (?:oceny|akceptacji)/iu,
  /^(?:(?:the |your )?(?:side-by-side )?(?:preview|changes|result|results|update|comparison|build|work|it) (?:is |are )?)?ready for (?:your )?(?:review|feedback|approval)\b/iu,
  /^(?:please (?:review|rate|evaluate|approve) |(?:waiting for|awaiting) your (?:review|feedback|approval))/iu,
];
const DIRECT = [
  /^(?:czy (?:mam|możesz|wolisz|wybierasz|akceptujesz|potwierdzasz|ocenisz)|co wybierasz)/iu,
  /^(?:któr[ąye]|jaki|jaką) .{0,80}(?:wybierasz|wolisz|mam |zatwierdzasz)/iu,
  /^(?:can|could|would) you (?:please )?(?:check|review|choose|pick|provide|share|decide|clarify)/iu,
  /^(?:(?:which|what) .{0,80}(?:do you|would you|should I)|should I |how (?:would you like me|should I) )/iu,
];
const BLOCKED =
  /^(?:i(?:'m| am) blocked (?:on |by |until )|i (?:can(?:not|'t)|need your .{0,60} to) (?:continue|proceed)|(?:nie mogę (?:kontynuować|ruszyć dalej|przejść dalej)|potrzebuję twojej (?:decyzji|pomocy|zgody)|czekam na twoją (?:odpowiedź|decyzję|zgodę))|(?:authentication|login|sign[- ]in) required|(?:wymagane|konieczne) logowanie)/iu;

function contentLines(lines) {
  return lines.filter((line) => !CLI_FOOTER.test(line) && !COUNTER.test(line));
}

function busy(line) {
  return WORKING.test(line) || SPINNER.test(line) || TASK_STEP.test(line);
}

function safeDetail(text) {
  // Keep the summary out of paths, credentials and diagnostic identifiers.
  const sensitive =
    /[\\/@<>=\u0000-\u001f]|[\w-]{25,}|\b(?:api[ _-]?key|token|password|secret|bearer|error id|hasło|klucz)\b/iu;
  if (sensitive.test(text.replace(/\bA\/B\b/g, 'AB'))) return '';
  return text.length > 180 ? text.slice(0, 177) + '…' : text;
}

export function readAttention(terminal) {
  const screen = visibleLines(terminal, true);
  if (decisionIn(screen)) return null;
  const editor = screen.findLastIndex((line) => /^(?:›|❯)(?:\s|$)/u.test(line));
  const end = editor < 0 ? screen.length : editor;
  const step = screen.slice(Math.max(0, end - 5), end);
  const at = step.findLastIndex((line) => busy(line));
  if (at >= 0 && step.slice(at + 1).every((line) => /^(?:└\s*)?(?:tip|wskazówka)\s*:/iu.test(line))) {
    const title = step[at].match(TASK_STEP)?.[1];
    return { kind: 'working', detail: title && !WORKING.test(step[at]) ? safeDetail(title) : '' };
  }
  const lines = contentLines(screen);
  if (busy(lines.at(-1) || '')) return { kind: 'working', detail: '' };
  // Ignore pasted requests and old turns. Require an assistant/warning
  // marker if the terminal still shows an echoed user prompt.
  const input = lines.findLastIndex((line) => /^(?:[>❯›$]|(?:user|you|użytkownik):)/iu.test(line));
  const output = lines.findLastIndex((line) => /^[•●✦⏺⚠✕✖]/u.test(line));
  if (input >= output && input !== -1) return null;
  const tail = lines.slice(Math.max(0, output, lines.length - 8));
  if (!tail.length) return null;
  tail[0] = tail[0].replace(/^[•●✦⏺⚠✕✖]\uFE0F?\s*/u, '');
  const text = tail.join(' ');
  if (QUOTA.test(text)) {
    // Discard a previous error once newer terminal output has arrived.
    const extra = /^(?:please upgrade|your subscription|error id:|id błędu:|[0-9a-f-]{8,}$)/iu;
    if (tail.slice(1).some((line) => !RESET.test(line) && !extra.test(line))) return null;
    const reset = text.match(RESET)?.[1]?.trim();
    return reset ? { kind: 'quota', detail: '', reset } : { kind: 'quota', detail: '' };
  }
  for (const [kind, tag] of TAGS) {
    const line = tail.at(-1);
    if (tag.test(line)) return { kind, detail: safeDetail(line.replace(tag, '')) };
  }
  const sentences = text.split(/(?<=[.!?])\s+/u);
  const last = sentences.at(-1);
  if (last.endsWith('?') && DIRECT.some((rule) => rule.test(last)))
    return { kind: 'question', detail: safeDetail(last) };
  const prompt = /^(?:bez commitów|no commits|nothing (?:was )?(?:pushed|committed))/iu.test(last)
    ? sentences.at(-2) || ''
    : last;
  if (BLOCKED.test(prompt)) return { kind: 'blocked', detail: safeDetail(prompt) };
  if (REVIEW.some((rule) => rule.test(prompt))) return { kind: 'review', detail: safeDetail(prompt) };
  return null;
}

export function readActivityStamp(terminal, includeSpinner = false) {
  const lines = contentLines(visibleLines(terminal, true));
  // No terminal contents in the stored value. Spinner glyphs, elapsed
  // time and usage counters redraw even when the answer has not changed.
  let hash = 2166136261;
  for (const line of lines) {
    if (!includeSpinner && busy(line)) continue;
    const stable = includeSpinner ? line : line.replace(RESET, '').replace(/^[⠁-⣿]\s*/u, '');
    for (let i = 0; i < stable.length; i++) hash = Math.imul(hash ^ stable.charCodeAt(i), 16777619);
    hash = Math.imul(hash ^ 10, 16777619);
  }
  return (hash >>> 0).toString(36);
}

// Only inspect the live editor at the cursor. A previous prompt in scrollback
// or a CLI approval menu must never be treated as a message to submit.
export function promptDraft(term) {
  const b = term?.buffer?.active;
  if (!Number.isInteger(b?.cursorY) || !b.getLine) return null;
  const line = (i) => b.getLine((b.baseY ?? 0) + i)?.translateToString(true) || '';
  const cursor = b.cursorY;
  const wrapped = (i) => b.getLine((b.baseY ?? 0) + i)?.isWrapped;
  const parts = [];
  for (let i = cursor; i >= Math.max(0, cursor - 20); i--) {
    const raw = line(i);
    if (wrapped(i)) {
      parts.unshift(raw.trim());
      continue;
    }
    const marker = raw.match(/^\s*(?:[│┃]\s*)?([›❯>])(?:[\s\u00a0]|$)(.*)$/u);
    if (marker) {
      if (
        marker[1] === '>' &&
        !/shortcuts|gemini|type your message/i.test([raw, line(i + 1), line(i + 2)].join(' '))
      )
        return null;
      const input = marker[2].replace(/[│┃]\s*$/u, '').trim();
      if (
        !parts.length &&
        /^(?:ask codex to do anything|type your message(?: or .*)?|try ["“].*["”])$/i.test(input)
      )
        return '';
      // Include continuation lines below a cursor placed in the middle of
      // a draft. Never read past a frame, a blank line or a status footer.
      for (let j = cursor + 1; j < term.rows; j++) {
        const next = line(j);
        if (wrapped(j)) {
          parts.push(next.trim());
          continue;
        }
        if (
          !/^\s{2,}\S/u.test(next) ||
          /^[─━═⏵▶]/u.test(next.trim()) ||
          CLI_FOOTER.test(next.trim()) ||
          COUNTER.test(next.trim())
        )
          break;
        parts.push(next.trim());
      }
      return [input, ...parts].join('\n').trim();
    }
    if (raw.trim() && !/^\s{2,}/u.test(raw)) return null;
    if (/^[─━═⏵▶]/u.test(raw.trim()) || CLI_FOOTER.test(raw.trim())) return null;
    parts.unshift(raw.trim());
  }
  return null;
}
const compact = (s) => s.normalize('NFC').replace(/\s+/gu, '');
export function matchesDraft(draft, text) {
  if (typeof draft !== 'string' || !draft.trim() || typeof text !== 'string') return false;
  // Soft wraps in narrow TUIs may split paths. Ignore only layout whitespace.
  return compact(draft) === compact(text);
}

// Only wait for a slow or partial echo. Never re-paste, or submit a different
// draft. The caller rechecks the input epoch and any decisions at every read.
export async function awaitEcho(text, knownPrompt, inspect, submit) {
  const deadline = Date.now() + 1800;
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, attempt ? 80 : 240));
    const snapshot = await inspect();
    if (!snapshot || Date.now() > deadline) return false;
    if (snapshot.redrawing) continue;
    const { draft } = snapshot;
    if ((!knownPrompt && draft === null) || matchesDraft(draft, text)) return submit();
    if (draft === null || !compact(text).startsWith(compact(draft))) return false;
  }
  return false;
}

// The server and a dashboard attached to an older server observe the same
// signals. Updating the spinner proves liveness but isn't progress on the task.
export function sampleActivity(terminal, previous, decision, now = Date.now()) {
  const stamp = readActivityStamp(terminal);
  const signal = decision ? null : readAttention(terminal);
  const last = previous?.activity;
  const changed =
    stamp !== previous?.stamp ||
    signal?.kind !== last?.signal?.kind ||
    signal?.detail !== last?.signal?.detail;
  const activity = { changedAt: changed ? now : last.changedAt, signal };
  const editor = decision ? null : promptDraft(terminal);
  if (editor) activity.hasDraft = true;
  if (editor === '') activity.emptyPrompt = true;
  let pulse;
  if (signal?.kind === 'working') {
    pulse = readActivityStamp(terminal, true);
    activity.pulseAt = pulse === previous?.pulse ? last.pulseAt : now;
  }
  return { stamp, pulse, activity };
}

// Presentation only. Hints never change the PTY state or grant permissions.
// A frozen spinner, an unknown cursor position or a new process is not an
// invitation to submit. Require the empty, live CLI editor after a busy turn.
export function queueState(m, generation) {
  if (!m || m.generation !== generation || !['running', 'waiting'].includes(m.state)) return 'ended';
  if (m.state === 'waiting' || m.decision) return 'approval';
  if (m.activity?.hasDraft) return 'draft';
  const kind = m.activity?.signal?.kind;
  if (kind && !['review', 'done', 'quiet'].includes(kind)) return kind;
  return m.activity?.emptyPrompt ? 'ready' : 'unknown';
}
// Decide per recipient. Only ordinary messages can wait for an empty editor.
export function noteRoute(member, text, queued = false) {
  const reason = queueState(member, member.generation);
  if (reason === 'ended') return 'blocked';
  const occupied = reason === 'approval' || reason === 'draft';
  if (text.trimStart().startsWith('/')) return occupied || queued ? 'blocked' : 'send';
  if (queued || occupied) return 'queue';
  // Codex accepts steering input during a turn. Require a live, empty editor
  // before relying on that capability. Never flush an older queue this way.
  if (reason === 'working' && !(/^codex[2-8]?$/.test(member.id) && member.activity.emptyPrompt))
    return 'queue';
  return 'send';
}
export function agentHint(member, minutes, now = Date.now()) {
  if (member.state !== 'running' || member.decision || !member.activity) return null;
  const { signal, changedAt } = member.activity;
  // Don't leave a frozen progress indicator moving forever after a CLI stalls.
  const stale = signal?.kind === 'working' && now - member.activity.pulseAt >= 15000;
  if (signal && !stale) return signal;
  if (minutes > 0 && Number.isFinite(changedAt) && now - changedAt >= minutes * 60000)
    return { kind: 'quiet', detail: '' };
  return null;
}

// Shared by the room and the read-only project view. An idle editor, a result
// posted for a teammate and a closed terminal are not evidence of completion.
export function workStatus(member, room, now = Date.now(), minutes = 3) {
  const last = room?.last;
  const local =
    last?.agent === member.id &&
    last.kind === 'result' &&
    /^(?:[\p{L}\d_.-]{1,35}\s+){0,3}(?:zakończon[aye] lokalnie|gotowe lokalnie|completed locally|done locally)(?:[.!:,]|$)/iu.test(
      last.body?.trim(),
    );
  if (member.state !== 'running')
    return local && ['archived', 'exited'].includes(member.state) ? 'local' : member.state;
  if (member.decision) return 'waiting';
  const kind = agentHint(member, minutes, now)?.kind;
  if (kind === 'working' || kind === 'quota' || kind === 'blocked') return kind;
  if (member.activity?.hasDraft && !['question', 'review'].includes(kind)) return 'draft';
  if (local && (!kind || kind === 'quiet' || kind === 'done')) return 'local';
  return kind || 'running';
}

// Visual activity is tied to terminal state. The animation does not measure tokens or throughput.
export const LochFlow = (() => {
  const flows = new Map();
  function stop(root) {
    flows.get(root)?.();
    flows.delete(root);
  }
  function connect(root, nodes, colors) {
    stop(root);
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d');
    canvas.setAttribute('aria-hidden', 'true');
    const buttons = Array.from(root.children),
      hub = nodes.findIndex((n) => n.id === 'hub'),
      reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    root.classList.toggle('many', nodes.length > 3);
    if (nodes.length > 3) {
      for (const [i, button] of buttons.entries()) {
        const col = i < hub ? 1 : i === hub ? 2 : 3;
        const rows = col === 1 ? hub : col === 2 ? 1 : nodes.length - hub - 1;
        const index = i <= hub ? i : i - hub - 1;
        const row = col === 2 ? hub : 1 + hub - rows + index * 2;
        button.style.gridArea = row + ' / ' + col + ' / span 2';
      }
    }
    root.prepend(canvas);
    let frame = null,
      visible = false,
      animating = false,
      stopped = false,
      w = 0,
      h = 0,
      last = 0,
      points = [],
      hover = -1;
    const glow = (x, y, r, c, a) => {
      ctx.globalAlpha = a;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, c);
      g.addColorStop(1, c + '00');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    function layout() {
      if (stopped) return;
      const r = root.getBoundingClientRect();
      if (!r.width || !r.height) {
        points = [];
        restart();
        return;
      }
      const scale = Math.min(2, window.devicePixelRatio || 1);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      points = buttons.map((b) => {
        const p = b.querySelector('.avatar').getBoundingClientRect();
        return [p.left + p.width / 2 - r.left, p.top + p.height / 2 - r.top];
      });
      restart();
    }
    function paint(ms, force = false) {
      if (!points.length || (!force && ms - last < 1000 / 32)) return;
      last = ms;
      const t = animating ? ms * 0.001 : 0;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      const [x2, y2] = points[hub];
      glow(x2, y2, 68, '#8653fa', 0.17 + Math.sin(t * 3) * 0.035);
      for (const [i, n] of nodes.entries()) {
        if (i === hub) continue;
        const [x, y] = points[i],
          working = n.state === 'working',
          moving = animating && working;
        const key = n.id.replace(/[2-8]$/, '');
        const base = Object.hasOwn(colors, key) ? colors[key] : '#9383ff',
          c = n.state === 'waiting' ? '#ffa543' : base;
        const intensity = working ? (moving && (hover === i || hover === hub) ? 1 : 0.8) : 0.24;
        const d = x2 - x,
          dy = y2 - y,
          amp = Math.min(25, Math.abs(d) * 0.155);
        // The entire idle link stays fixed, even when its neighbour animates.
        const phase = i * 2.7 - (moving ? t * 2.25 : 0);
        glow(x, y, 56, c, intensity * (0.16 + 0.045 * Math.sin(phase * 1.6)));
        const line = ctx.createLinearGradient(x, y, x2, y2);
        line.addColorStop(0, c);
        line.addColorStop(0.45, c);
        line.addColorStop(1, '#9481ff');
        function pt(u, band) {
          const envelope = Math.sin(u * Math.PI);
          const wave = Math.sin(u * Math.PI * 2.2 + phase + band * 0.53);
          const bend = nodes.length > 5 ? (i % 2 === 0 ? -1 : 1) * 12 : 0;
          return [
            x + u * d,
            y +
              u * dy +
              envelope *
                (bend + amp * (wave * 0.57 + band * 0.22 + Math.cos(phase * 0.66 + u * 9 + band) * 0.12)),
          ];
        }
        ctx.lineCap = 'round';
        for (let band = -2; band <= 2; band++) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          for (let j = 1; j <= 52; j++) ctx.lineTo(...pt(j / 52, band));
          ctx.strokeStyle = line;
          ctx.globalAlpha = intensity * (band === 0 ? 0.58 : 0.24);
          ctx.lineWidth = band === 0 ? 1.55 : 0.88;
          ctx.stroke();
          if (band === 0) {
            ctx.lineWidth = 6;
            ctx.globalAlpha = 0.084 * intensity;
            ctx.stroke();
          }
        }
        if (!moving) continue;
        for (let j = 0; j < 3; j++) {
          const speed = 0.46 + j * 0.086;
          const u = (t * speed + j * 0.39 + i * 0.24) % 1;
          const [px, py] = pt(u, j - 1);
          const tint = j === 1 ? '#ba9bff' : c;
          for (let z = 0; z < 12; z++) {
            const start = u - z * 0.012,
              end = start - 0.013;
            if (end < 0) break;
            ctx.beginPath();
            ctx.moveTo(...pt(start, j - 1));
            ctx.lineTo(...pt(end, j - 1));
            ctx.lineWidth = 1.8 - z * 0.1;
            ctx.strokeStyle = tint;
            ctx.globalAlpha = (1 - z / 12) * intensity;
            ctx.stroke();
          }
          glow(px, py, 11, tint, 0.7 * intensity);
          glow(px, py, 4, '#fffada', 0.9);
          ctx.globalAlpha = 0.94 * intensity;
          ctx.fillStyle = '#fffcf5';
          ctx.beginPath();
          ctx.arc(px, py, 1.35, 0, 2 * Math.PI);
          ctx.fill();
        }
        for (let j = 0; j < 18; j++) {
          const u = (t * 0.081 + j * 0.4387 + i * 0.139) % 1;
          const [a, b] = pt(u, 1);
          ctx.globalAlpha = (0.2 + 0.19 * Math.sin(phase + 0.83 * j)) * intensity;
          ctx.fillStyle = c;
          ctx.fillRect(a, b + Math.sin(j * 79 + phase * 0.49) * (9 + j), 1.25, 1.25);
        }
      }
      ctx.globalAlpha = 1;
    }
    function canAnimate() {
      return (
        visible &&
        points.length > 0 &&
        root.isConnected &&
        !document.hidden &&
        !reduced.matches &&
        !document.body.classList.contains('still') &&
        nodes.some((n, i) => i !== hub && n.state === 'working')
      );
    }
    function loop(ms) {
      frame = null;
      if (stopped) return;
      if (!canAnimate()) return restart();
      paint(ms);
      frame = requestAnimationFrame(loop);
    }
    function restart() {
      if (stopped) return;
      if (frame !== null) cancelAnimationFrame(frame);
      animating = canAnimate();
      root.classList.toggle('flow-active', animating);
      paint(performance.now(), true);
      frame = animating ? requestAnimationFrame(loop) : null;
    }
    const size = new ResizeObserver(layout),
      intersection = new IntersectionObserver((entries) => {
        visible = entries.at(-1).isIntersecting;
        restart();
      });
    const motion = new MutationObserver(restart);
    motion.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    size.observe(root);
    intersection.observe(root);
    reduced.addEventListener('change', restart);
    document.addEventListener('visibilitychange', restart);
    buttons.forEach((b, i) => {
      b.onmouseenter = () => (hover = i);
      b.onmouseleave = () => (hover = -1);
    });
    layout();
    flows.set(root, () => {
      stopped = true;
      size.disconnect();
      intersection.disconnect();
      motion.disconnect();
      reduced.removeEventListener('change', restart);
      document.removeEventListener('visibilitychange', restart);
      if (frame !== null) cancelAnimationFrame(frame);
      root.classList.remove('flow-active');
      buttons.forEach((b) => {
        b.onmouseenter = b.onmouseleave = null;
      });
      canvas.remove();
    });
  }
  return { connect, stop };
})();

// Only cumulative token readings share a unit. A CLI may already include cache
// reads in its total. Never add cache, context or a single reply a second time.
export function compareUsage(members, baseline) {
  const kinds = { total: 0, output: 0, turn: 0, reported: 0, context: 0, cache: 0, missing: 0 };
  let sum = 0;
  for (const { usage } of members) {
    const { kind, tokens, remaining } = usage || {};
    const valid = Number.isSafeInteger(tokens) && tokens >= 0;
    if (kind === 'context' && Number.isFinite(remaining)) kinds.context++;
    else if (!valid || !Object.hasOwn(kinds, kind)) kinds.missing++;
    else {
      kinds[kind]++;
      if (kind === 'total') sum += tokens;
    }
  }
  const count = members.length;
  const measured = kinds.total;
  const total = measured && Number.isSafeInteger(sum) ? sum : null;
  const complete = total !== null && measured === count;
  const solo = Number.isSafeInteger(baseline) && baseline > 0 ? baseline : null;
  const delta = complete && solo !== null ? total - solo : null;
  const percent = delta === null ? null : (delta / solo) * 100;
  return { total, count, measured, complete, kinds, baseline: solo, delta, percent };
}

// Roles take precedence over provider defaults. Match stems in Polish and
// English so the routing stays local, deterministic and independent of locale.
function specialty(text) {
  const words = String(text || '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  if (
    /\b(review|przeglad|analiz|analy[sz]|audit|audyt|weryfik|zweryfik|sprawdz|verify|check|test|qa\b|research)/.test(
      words,
    )
  )
    return 'review';
  if (
    /\b(visual|wizual|referenc|obraz|image|grafik|zdjec|screen|zrzut|animac|animat|film|video|wideo|vfx|design|ui\b|ux\b)/.test(
      words,
    )
  )
    return 'visual';
  if (
    /\b(kod|code|coding|program|develop|implement|integr|napraw|wdroz|zbuduj|fix|debug|refactor|refaktor|build|backend|frontend|api\b)/.test(
      words,
    )
  )
    return 'code';
  return null;
}

export function recommendLead(task, members, team = []) {
  const aim = specialty(task);
  const defaults = { codex: 'code', claude: 'review', gemini: 'visual', copilot: 'review' };
  let best = { id: null, reason: 'none' };
  let high = -1;
  for (const m of members) {
    const base = m.id.replace(/[2-8]$/, '');
    const config = team.find((s) => s.id === m.id);
    if (
      !Object.hasOwn(defaults, base) ||
      m.state !== 'running' ||
      m.decision ||
      m.activity?.hasDraft ||
      m.available === false ||
      config?.available === false ||
      config?.enabled === false
    )
      continue;
    const signal = m.activity?.signal?.kind;
    if (signal && !['working', 'quiet', 'done'].includes(signal)) continue;
    const role = specialty(config?.role || m.role);
    const match = aim && aim === (role || defaults[base]);
    // Prefer a free terminal even when the specialist is busy. Keep roster
    // order on ties, including distinct instances of the same provider.
    const score = (signal === 'working' ? 0 : 4) + (match ? 2 + Number(!!role) : 0);
    if (score > high) {
      best = { id: m.id, reason: match ? aim : 'available' };
      high = score;
    }
  }
  return best;
}
