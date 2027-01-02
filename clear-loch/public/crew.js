// The team as small robots. Every pose and bubble comes from a real state or message.
import { spoken } from './voice.js';
const el = (tag, cls = '', text = '') => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
};
// Each CLI has its own head shape. The light from below shows the state, never the brand.
const heads = {
  codex: 'x="10" y="14" width="130" height="96" rx="32"',
  claude: 'x="16" y="6" width="118" height="107" rx="53"',
  other: 'x="5" y="21" width="140" height="87" rx="43"',
};
let drawn = 0;
const robot = (id) => {
  const head = heads[id.replace(/[2-8]$/, '')] || heads.other,
    u = `bot${++drawn}`;
  return `<svg viewBox="0 0 150 146" aria-hidden="true">
  <defs>
    <linearGradient id="${u}a" x1="0" y1="0" x2="0" y2="1"><stop class="botTop"/><stop class="botMid" offset=".5"/><stop class="botLow" offset="1"/></linearGradient>
    <radialGradient id="${u}b" cx=".5" cy="1.12" r=".75"><stop class="botLight"/><stop class="botLight" offset=".45" stop-opacity=".42"/><stop class="botLight" offset="1" stop-opacity="0"/></radialGradient>
    <linearGradient id="${u}c" x1="0" y1="0" x2="0" y2="1"><stop class="botRim" stop-opacity=".5"/><stop class="botRim" offset=".4" stop-opacity=".09"/><stop class="botLight" offset=".7" stop-opacity=".5"/><stop class="botLight" offset="1"/></linearGradient>
    <radialGradient id="${u}d"><stop class="botLight" stop-opacity=".8"/><stop class="botLight" offset="1" stop-opacity="0"/></radialGradient>
  </defs>
  <ellipse class="botFloor" cx="75" cy="135" rx="64" ry="9" fill="url(#${u}d)"/>
  <g class="botUp">
    <rect ${head} fill="url(#${u}a)"/><rect class="botGlow" ${head} fill="url(#${u}b)"/><rect ${head} fill="none" stroke="url(#${u}c)" stroke-width="1.8"/>
    <g class="botGaze"><g class="botEyes"><rect x="51" y="45" width="12" height="24" rx="6"/><rect x="87" y="45" width="12" height="24" rx="6"/></g></g>
    <path class="botSmile" d="M47 63q10-16 20 0M83 63q10-16 20 0"/>
  </g>
</svg>`;
};
const poses = {
  working: 'busy',
  waiting: 'asks',
  question: 'asks',
  blocked: 'asks',
  quota: 'asks',
  done: 'happy',
  local: 'happy',
  review: 'happy',
};

export class Crew {
  // avatar(id), who(id), pick(id), label(member)
  constructor(box, app) {
    Object.assign(this, { box, bots: new Map() }, app);
    box.classList.add('crew');
  }
  draw(list, { last = null, empty = '' } = {}) {
    const key = list.map((m) => m.id).join();
    if (key !== this.key || !list.length) {
      this.key = key;
      this.said = undefined;
      this.bots.clear();
      this.box.replaceChildren(...(list.length ? list.map((m) => this.build(m)) : [el('span', 'muted', empty)]));
      this.box.classList.toggle('many', list.length > 4);
    }
    const talks = last && this.bots.has(last.agent) && !['exited', 'archived'].includes(list.find((m) => m.id === last.agent)?.state) ? last : null;
    const order = list.map((m) => m.id);
    list.forEach((m, i) => {
      const { root, name, note, bubble } = this.bots.get(m.id);
      const pose = poses[m.state] || (['exited', 'archived', 'failed'].includes(m.state) ? 'off' : 'calm');
      const from = talks && talks.agent !== m.id ? order.indexOf(talks.agent) : -1;
      root.className = `bot ${m.id.replace(/[2-8]$/, '')} ${pose}${from < 0 ? '' : from < i ? ' looksLeft' : ' looksRight'}`;
      name.textContent = this.who(m.id);
      note.textContent = this.label(m);
      const text = talks?.agent === m.id ? spoken(String(talks.body).replace(/^[^\n]{1,70}: passed\n/, ''), 130) : pose === 'busy' ? '…' : pose === 'asks' ? '!' : '';
      bubble.hidden = !text;
      if (bubble.textContent !== text) bubble.textContent = text;
      bubble.classList.toggle('short', text.length === 1);
    });
    const said = talks ? JSON.stringify([talks.agent, talks.created, talks.body]) : '';
    // An old message is shown, but only a new one travels between the robots.
    if (this.said !== undefined && said && said !== this.said) this.send(talks.agent, order);
    this.said = said;
  }
  build(m) {
    // A friend's robots only show a status. There is nothing to open.
    const root = el(this.pick ? 'button' : 'div', 'bot'),
      figure = el('span', 'botFigure'),
      bubble = el('span', 'botBubble'),
      name = el('b'),
      note = el('span', 'botNote');
    if (this.pick) {
      root.type = 'button';
      root.onclick = () => this.pick(m.id);
    }
    figure.innerHTML = robot(m.id);
    const logo = this.avatar(m.id);
    logo.classList.add('botLogo');
    figure.append(logo);
    root.append(bubble, figure, name, note);
    this.bots.set(m.id, { root, name, note, bubble });
    return root;
  }
  send(from, order) {
    if (document.body.classList.contains('still') || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const at = (id) => {
      const a = this.bots.get(id).root.querySelector('.botFigure').getBoundingClientRect(),
        b = this.box.getBoundingClientRect();
      return [a.left - b.left + a.width / 2 - 13, a.top - b.top + a.height / 3];
    };
    const [x, y] = at(from);
    for (const id of order) {
      if (id === from) continue;
      const [u, v] = at(id);
      const letter = el('span', 'botLetter');
      this.box.append(letter);
      const step = (a, b, lift) => ({ transform: `translate(${a}px, ${b - lift}px)` });
      letter
        .animate([step(x, y, 0), step((x + u) / 2, (y + v) / 2, 34), step(u, v, 0)], { duration: 1500, easing: 'ease-in-out' })
        .finished.catch(() => {})
        .then(() => letter.remove());
    }
  }
}
