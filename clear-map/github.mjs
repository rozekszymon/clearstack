// GitHub in ClearMap, through the `gh` CLI and the person's own login (no tokens in ClearMap): the repo's issues as
// elements of the map with their status on a GitHub Project board, linked to the elements they are about, and the
// person's verdicts turned into issues: "To fix" opens one (or comments on the open one), "Accepted" closes it.
//
// Map definition: "github": { "repo": "owner/name", "project": { "owner": "owner", "number": 1 },
//                             "autoIssues": true, "label": "clearmap", "closedDays": 14,
//                             "ask": { "days": 21, "text": "…{number}…{title}…{days}…" } }
// An issue is linked to an element by a line "element: <id>" in its body (ClearMap writes it), or by the element's
// label in its title (kinds in github.titleKinds, labels of 5 letters or more).
import { execFile } from 'node:child_process';

const gh = (args, cwd) => new Promise((resolve, reject) => {
  execFile('gh', args, { cwd, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
    if (err) reject(new Error(`gh ${args.slice(0, 3).join(' ')}: ${(stderr || err.message).trim()}`));
    else resolve(stdout);
  });
});

const MARK = /^element:\s*(\S+)\s*$/gim;
const STATUS_COLOR = { Backlog: '#6d6a62', Todo: '#E8C14A', 'In progress': '#5EC2E8', Review: '#6d9bff', Done: '#2FAD6B' };

export function createGithub(cfg, cwd) {
  if (!cfg?.repo) return null;
  const label = cfg.label ?? 'clearmap';
  let cache = null, at = 0, loading = null, error = null, board = null;

  async function boardInfo() {
    if (board || !cfg.project) return board;
    const { owner, number } = cfg.project;
    const view = JSON.parse(await gh(['project', 'view', String(number), '--owner', owner, '--format', 'json'], cwd));
    const fields = JSON.parse(await gh(['project', 'field-list', String(number), '--owner', owner, '--format', 'json'], cwd));
    const status = fields.fields.find((f) => f.name === 'Status');
    board = { id: view.id, title: view.title, url: view.url, fieldId: status?.id, options: status?.options ?? [] };
    return board;
  }

  async function load() {
    const days = cfg.closedDays ?? 14;
    const fields = 'number,title,state,labels,assignees,url,body,updatedAt,closedAt';
    const open = JSON.parse(await gh(['issue', 'list', '-R', cfg.repo, '--state', 'open', '--limit', '500', '--json', fields], cwd));
    const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
    const closed = JSON.parse(await gh(['issue', 'list', '-R', cfg.repo, '--state', 'closed', '--limit', '200', '--search', `closed:>=${since}`, '--json', fields], cwd));
    const items = new Map();
    if (cfg.project) {
      await boardInfo();
      const list = JSON.parse(await gh(['project', 'item-list', String(cfg.project.number), '--owner', cfg.project.owner, '--limit', '1000', '--format', 'json'], cwd));
      for (const it of list.items ?? []) if (it.content?.number) items.set(it.content.number, { itemId: it.id, status: it.status ?? '' });
    }
    return [...open, ...closed].map((i) => ({ ...i, board: items.get(i.number) ?? null }));
  }

  async function issues(force = false) {
    if (!force && cache && Date.now() - at < 60e3) return cache;
    if (!loading) {
      loading = load().then((list) => { cache = list; at = Date.now(); error = null; }).catch((e) => { error = e.message; })
        .finally(() => { loading = null; });
    }
    await loading;
    return cache ?? [];
  }

  const linked = (issue) => [...(issue.body ?? '').matchAll(MARK)].map((m) => m[1]);

  // The issues as elements and links, added to the map the page gets; the map's own data stays as it is.
  async function decorate(graph) {
    if (!graph) return graph;
    const list = await issues();
    const ents = new Map(graph.entities.map((e) => [e.id, e]));
    const titleKinds = new Set(cfg.titleKinds ?? []);
    const byLabel = graph.entities.filter((e) => titleKinds.has(e.kind) && (e.label ?? '').length >= 5);
    const out = { ...graph, entities: [...graph.entities], relationships: [...graph.relationships], github: { repo: cfg.repo, board: board && { title: board.title, url: board.url, options: board.options.map((o) => o.name) }, error } };
    const open = new Map();
    for (const i of list) {
      const id = `issue:${i.number}`;
      const status = i.state === 'CLOSED' ? 'Done' : i.board?.status || (cfg.project ? 'not on the board' : 'open');
      const labels = (i.labels ?? []).map((l) => l.name);
      out.entities.push({
        id, kind: 'issue', group: 'issues', label: `#${i.number} ${i.title}`, detail: (i.body ?? '').replace(MARK, '').trim().slice(0, 600) || null,
        props: { status, labels: labels.join(', '), assignees: (i.assignees ?? []).map((a) => a.login).join(', '), updated: (i.updatedAt ?? '').slice(0, 16).replace('T', ' '), github: i.url },
        tags: [{ text: status, color: STATUS_COLOR[status] ?? '#9a968c' }, ...labels.filter((l) => /^prio:/.test(l)).map((l) => ({ text: l, color: l.includes('high') ? '#E0313F' : '#9a968c' }))],
        media: [], thumb: null, status: 'unchanged', issue: { number: i.number, url: i.url, state: i.state, itemId: i.board?.itemId ?? null, boardStatus: i.board?.status ?? null },
      });
      const targets = new Set(linked(i).filter((t) => ents.has(t)));
      for (const e of byLabel) if (new RegExp(`(^|[^\\p{L}])${e.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'iu').test(i.title)) targets.add(e.id);
      for (const t of targets) {
        out.relationships.push({ id: `${id} about ${t}`, from: id, to: t, kind: 'issue', label: 'about', status: 'unchanged' });
        if (i.state === 'OPEN') open.set(t, (open.get(t) ?? 0) + 1);
      }
    }
    for (const [t, n] of open) {
      const e = out.entities.find((x) => x.id === t);
      if (e) out.entities[out.entities.indexOf(e)] = { ...e, tags: [...(e.tags ?? []), { text: `GitHub ${n}`, color: '#E8C14A' }] };
    }
    // Open issues nobody touched for github.ask.days (an idea from long ago that never got in) become questions:
    // still want it? "No" closes it as not planned, "yes" moves it to github.fixStatus, "later" asks again later.
    const ask = cfg.ask;
    if (ask?.days) {
      const old = Date.now() - ask.days * 864e5;
      const skip = new Set(ask.skipStatus ?? ['In progress', 'Review']);
      const text = ask.text ?? 'Issue #{number} "{title}" has not moved for {days} days. Still want it?';
      out.questions = [...(out.questions ?? []), ...list
        .filter((i) => i.state === 'OPEN' && Date.parse(i.updatedAt) < old && !skip.has(i.board?.status))
        .map((i) => ({
          id: `issue:${i.number}`, ids: [`issue:${i.number}`], at: i.updatedAt.slice(0, 10), source: 'GitHub',
          text: text.replace('{number}', i.number).replace('{title}', i.title).replace('{days}', Math.floor((Date.now() - Date.parse(i.updatedAt)) / 864e5)),
          detail: (i.body ?? '').replace(MARK, '').trim().slice(0, 400) || null,
        }))];
    }
    return out;
  }

  // A verdict on an element: "fix" opens an issue on the board (or comments on the open one ClearMap made),
  // "accepted" closes the open issues ClearMap made for it. Returns a line for the person.
  async function onVerdict(entity, status, note, link) {
    if (!cfg.autoIssues || !entity || entity.kind === 'issue') return null;
    const list = await issues(true);
    const mine = list.filter((i) => i.state === 'OPEN' && linked(i).includes(entity.id));
    if (status === 'fix') {
      const text = note?.trim() || 'To fix (verdict on the map).';
      if (mine.length) {
        await gh(['issue', 'comment', String(mine[0].number), '-R', cfg.repo, '--body', `To fix again on the map:\n\n${text}`], cwd);
        return `Commented on #${mine[0].number}`;
      }
      const body = [text, '', `Map element: ${entity.kind} "${entity.label}".`, link ? `Map: ${link}` : '', '', `element: ${entity.id}`].filter((x) => x !== null).join('\n');
      await gh(['label', 'create', label, '-R', cfg.repo, '--color', '3F78FF', '--description', 'From the map (ClearMap)', '--force'], cwd);
      const url = (await gh(['issue', 'create', '-R', cfg.repo, '--title', `${entity.label}: ${text.split('\n')[0].slice(0, 70)}`, '--body', body, '--label', label], cwd)).trim();
      if (cfg.project) {
        const item = JSON.parse(await gh(['project', 'item-add', String(cfg.project.number), '--owner', cfg.project.owner, '--url', url, '--format', 'json'], cwd));
        await setStatus(item.id, cfg.fixStatus ?? 'Todo');
      }
      await issues(true);
      return `New issue: ${url}`;
    }
    if (status === 'accepted' && mine.length) {
      for (const i of mine) {
        await gh(['issue', 'close', String(i.number), '-R', cfg.repo, '--comment', `Accepted on the map${note?.trim() ? `: ${note.trim()}` : '.'}`], cwd);
      }
      await issues(true);
      return `Closed: ${mine.map((i) => `#${i.number}`).join(', ')}`;
    }
    return null;
  }

  async function setStatus(itemId, name) {
    const b = await boardInfo();
    const option = b?.options.find((o) => o.name === name);
    if (!b || !option) throw new Error(`No status "${name}" on the board`);
    await gh(['project', 'item-edit', '--id', itemId, '--project-id', b.id, '--field-id', b.fieldId, '--single-select-option-id', option.id], cwd);
  }

  async function move(number, name) {
    const list = await issues();
    const i = list.find((x) => x.number === number);
    if (!i?.board?.itemId) throw new Error(`#${number} is not on the board`);
    await setStatus(i.board.itemId, name);
    await issues(true);
  }

  // An answer to "still want it?" about an issue: "no" closes it as not planned, "yes" says so and moves it to
  // github.fixStatus on the board. Returns a line for the person.
  async function onAnswer(number, answer, note) {
    const said = note?.trim() ? `: ${note.trim()}` : '.';
    if (answer === 'no') {
      await gh(['issue', 'close', String(number), '-R', cfg.repo, '--reason', 'not planned', '--comment', `Not wanted any more (asked on the map)${said}`], cwd);
      await issues(true);
      return `Closed #${number} as not planned`;
    }
    if (answer === 'yes') {
      await gh(['issue', 'comment', String(number), '-R', cfg.repo, '--body', `Still wanted (asked on the map)${said}`], cwd);
      const i = (await issues()).find((x) => x.number === number);
      if (i?.board?.itemId && cfg.fixStatus) await setStatus(i.board.itemId, cfg.fixStatus);
      await issues(true);
      return `#${number}: still wanted${i?.board?.itemId && cfg.fixStatus ? `, moved to ${cfg.fixStatus}` : ''}`;
    }
    return null;
  }

  return { decorate, onVerdict, onAnswer, move, issues };
}
