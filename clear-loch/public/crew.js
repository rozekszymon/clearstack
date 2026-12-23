// The team as small robots. Every pose and bubble comes from a real state or message.
import { spoken } from './voice.js';
const el = (tag, cls = '', text = '') => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
};
const ROBOT = `<svg viewBox="0 0 120 124" aria-hidden="true">
  <g class="botUp">
    <path class="botLine" d="M60 20V11"/><circle class="botLamp" cx="60" cy="7" r="5"/>
    <rect class="botSkin" x="20" y="34" width="8" height="18" rx="4"/><rect class="botSkin" x="92" y="34" width="8" height="18" rx="4"/>
    <rect class="botSkin" x="26" y="19" width="68" height="47" rx="13"/>
    <rect class="botFace" x="34" y="28" width="52" height="29" rx="8"/>
    <g class="botEyes"><rect x="45" y="36" width="7" height="12" rx="3.5"/><rect x="68" y="36" width="7" height="12" rx="3.5"/></g>
    <path class="botSmile" d="M44 45q4.500-7 9 0M67 45q4.500-7 9 0"/>
  </g>
  <rect class="botBody" x="36" y="69" width="48" height="36" rx="10"/>
  <rect class="botArm left" x="22" y="74" width="11" height="29" rx="5.500"/>
  <rect class="botArm right" x="87" y="74" width="11" height="29" rx="5.500"/>
  <rect class="botDesk" x="4" y="112" width="112" height="6" rx="3"/>
  <path class="botLaptop" d="M38 84h44a4 4 0 0 1 4 4v24H34V88a4 4 0 0 1 4-4Z"/>
</svg>`;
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
    figure.innerHTML = ROBOT;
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
