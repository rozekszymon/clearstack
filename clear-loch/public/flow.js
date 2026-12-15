'use strict';
// Shared by the server's headless terminal and by dashboards attached to an
// already running v0.1 server. Only the current screen is eligible for a reply.
function visibleLines(terminal) {
  const b = terminal.buffer.active,
    lines = [];
  for (let i = 0; i < terminal.rows; i++) {
    const row = b.getLine(b.viewportY + i);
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
  const lines = visibleLines(terminal);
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

// Visual activity is tied to terminal state. The animation does not measure tokens or throughput.
export const LochFlow = (() => {
  const flows = new Map();
  function stop(root) {
    flows.get(root)?.();
    flows.delete(root);
  }
  function connect(root, nodes, colors, live) {
    stop(root);
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d');
    canvas.setAttribute('aria-hidden', 'true');
    const buttons = Array.from(root.children),
      hub = nodes.findIndex((n) => n.id === 'hub');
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
    let frame = 0,
      visible = false,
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
      const r = root.getBoundingClientRect();
      if (!r.width || !r.height) return;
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
      paint(0, true);
    }
    function paint(ms, force = false) {
      if (!points.length || (!force && ms - last < 1000 / 32)) return;
      last = ms;
      const still = document.body.classList.contains('still'),
        t = still ? 0 : ms * 0.001;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      const [x2, y2] = points[hub];
      glow(x2, y2, 68, '#8653fa', 0.17 + Math.sin(t * 3) * 0.035);
      for (const [i, n] of nodes.entries()) {
        if (i === hub) continue;
        const [x, y] = points[i],
          waiting = n.state === 'waiting';
        const alive = !live || waiting || n.state === 'running';
        const key = n.id.replace(/[2-8]$/, '');
        const base = Object.hasOwn(colors, key) ? colors[key] : '#9383ff',
          c = waiting ? '#ffa543' : base;
        const intensity = alive ? (hover === i || hover === hub ? 1 : 0.8) : 0.24;
        const d = x2 - x,
          dy = y2 - y,
          amp = Math.min(25, Math.abs(d) * 0.155);
        const phase = t * (waiting ? 1.35 : 2.25) + i * 2.7;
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
        if (!alive) continue;
        for (let j = 0; j < 3; j++) {
          const speed = (waiting ? 0.25 : 0.46) + j * 0.086;
          const time = (t * speed + j * 0.39 + i * 0.24) % 1;
          const sign = j === 1 ? -1 : 1,
            u = j === 1 ? 1 - time : time;
          const [px, py] = pt(u, j - 1);
          const tint = j === 1 ? '#ba9bff' : c;
          for (let z = 0; z < 12; z++) {
            const start = u - sign * z * 0.012,
              end = start - sign * 0.013;
            if (end < 0 || end > 1) continue;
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
          ctx.globalAlpha = (0.2 + 0.22 * Math.sin(phase + 0.83 * j)) * intensity;
          ctx.fillStyle = c;
          ctx.fillRect(a, b + Math.sin(j * 79 + phase * 0.49) * (9 + j), 1.25, 1.25);
        }
      }
      ctx.globalAlpha = 1;
    }
    function loop(ms) {
      frame = 0;
      if (!visible || document.hidden || !root.isConnected) return;
      paint(ms);
      if (!document.body.classList.contains('still')) frame = requestAnimationFrame(loop);
    }
    function restart() {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(loop);
    }
    const size = new ResizeObserver(layout),
      intersection = new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        restart();
      });
    const motion = new MutationObserver(() => {
      paint(performance.now(), true);
      restart();
    });
    motion.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    size.observe(root);
    intersection.observe(root);
    document.addEventListener('visibilitychange', restart);
    buttons.forEach((b, i) => {
      b.onmouseenter = () => (hover = i);
      b.onmouseleave = () => (hover = -1);
    });
    layout();
    flows.set(root, () => {
      size.disconnect();
      intersection.disconnect();
      motion.disconnect();
      document.removeEventListener('visibilitychange', restart);
      cancelAnimationFrame(frame);
      canvas.remove();
    });
  }
  return { connect, stop };
})();
