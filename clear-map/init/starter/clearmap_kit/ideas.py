"""Ideas against the project: what the person asked Claude Code for, whether it got in, and questions about the rest.

  python .clearmap/clearmap_kit/ideas.py --judge          new prompts to ideas, then a verdict for every idea (claude -p)
  python .clearmap/clearmap_kit/ideas.py --prepare DIR    the same without a signed-in CLI: the next batch as DIR/<stage>.txt
  python .clearmap/clearmap_kit/ideas.py --apply DIR      ... answered by any Claude session into DIR/<stage>.answer.json
  python .clearmap/clearmap_kit/ideas.py                  the ideas and their state

Ideas come from the person's own prompts in this repo's Claude Code transcripts (~/.claude/projects, local) and, if the
map passes them, from docs (`doc_ideas`: one idea per heading). Claude reads the prompts once and writes down only the
ideas (short, no prompt text), then judges each idea against the evidence: commit subjects, changelog headings and the
map's own elements. All of it goes to `.clearmap/ideas/<computer>.json`, so every computer sees the same ideas.

On the map (`project(m, root)`): filter group `ideas`, an element per idea with its state, and `m.questions`: every idea
that did not get in and is older than ASK_AFTER days ("we talked about X on 30.11, it never got in: still want it?").
ClearMap keeps the answers in `.clearmap/<map>.answers.json`; an idea answered "no" is dropped here.
"""
import hashlib
import json
import os
import re
import socket
import subprocess
import sys
from datetime import datetime, timedelta, timezone

IDEAS_DIR = '.clearmap/ideas/'
ASK_AFTER = 7
REJUDGE = 7
MODEL = os.environ.get('CLEARMAP_MODEL', 'claude-opus-5-5')
STATUS = {'done': ('in', '#2FAD6B'), 'partly': ('partly', '#E8C14A'), 'not': ('not in', '#EC5A31'),
          'dropped': ('dropped', '#9a968c'), 'wanted': ('wanted again', '#5EC2E8'), 'unjudged': ('not judged', '#C9B48A')}
SECRET = re.compile(r'(sk-|ghp_|gho_|github_pat_|xox[bp]-|AKIA)[A-Za-z0-9_\-]{8,}|(?i:(api[_-]?key|token|password|secret)\s*[:=]\s*\S+)')
NOT_A_PROMPT = re.compile(r'^(<|This session is being continued|\[Request interrupted|Background \(from the session|Caveat:)')


def hid(*parts):
    return hashlib.sha1('|'.join(parts).encode('utf-8')).hexdigest()[:10]


def main_tree(root):
    common = subprocess.run(['git', 'rev-parse', '--git-common-dir'], cwd=root, capture_output=True, text=True).stdout.strip()
    return os.path.dirname(os.path.abspath(os.path.join(root, common))) if common else root


def doc_ideas(root, path, level=2, source=None):
    """One idea per heading of a markdown doc (e.g. a notes or wishes file), dated by git blame of the heading."""
    try:
        text = open(os.path.join(root, path), encoding='utf-8').read()
    except OSError:
        return []
    out, mark = [], '#' * level + ' '
    lines = text.splitlines()
    for i, line in enumerate(lines, 1):
        if line.startswith(mark):
            body = next((l.strip() for l in lines[i:i + 8] if l.strip() and not l.startswith('#')), '')
            at = subprocess.run(['git', 'log', '-1', '--format=%cs', '-L', f'{i},{i}:{path}'], cwd=root, capture_output=True,
                                text=True).stdout[:10] or None
            title = line[len(mark):].strip()
            out.append({'id': hid(path, title), 'title': title[:140], 'text': body[:300], 'at': at,
                        'source': source or path, 'where': f'{path}:{i}'})
    return out


def prompts(root):
    """The person's own prompts in this repo and its worktrees (no tool results, no messages of other sessions)."""
    base = os.path.join(os.path.expanduser('~'), '.claude', 'projects')
    key = re.sub(r'[^A-Za-z0-9]', '-', os.path.abspath(main_tree(root)))
    out = {}
    for d in (sorted(os.listdir(base)) if os.path.isdir(base) else []):
        if d != key and not d.startswith(key + '-'):
            continue
        for name in os.listdir(os.path.join(base, d)):
            if not name.endswith('.jsonl'):
                continue
            for line in open(os.path.join(base, d, name), encoding='utf-8', errors='replace'):
                if '"type":"user"' not in line[:600]:
                    continue
                try:
                    x = json.loads(line)
                except ValueError:
                    continue
                if x.get('isMeta') or x.get('toolUseResult') is not None or x.get('isSidechain'):
                    continue
                c = (x.get('message') or {}).get('content')
                text = c if isinstance(c, str) else ' '.join(b.get('text', '') for b in c or [] if isinstance(b, dict) and b.get('type') == 'text')
                text = re.sub(r'^(\s*\[[^\]]*\]\s*)+', '', ' '.join(text.split()))
                if len(text) < 40 or NOT_A_PROMPT.match(text) or 'from the session that started this one' in text:
                    continue
                pid = hid(x.get('promptId') or x.get('uuid') or text)
                out.setdefault(pid, {'pid': pid, 'at': (x.get('timestamp') or '')[:10], 'text': SECRET.sub('[hidden]', text)[:1500]})
    return sorted(out.values(), key=lambda p: p['at'])


def my_file(root):
    return os.path.join(root, IDEAS_DIR, re.sub(r'[^\w-]', '_', socket.gethostname().split('.')[0].lower()) + '.json')


def load(root):
    mine = {'ideas': [], 'verdicts': {}, 'seen': []}
    if os.path.exists(my_file(root)):
        mine.update(json.load(open(my_file(root), encoding='utf-8')))
    return mine


def read_all(root):
    """Ideas and verdicts of every computer (newest verdict wins)."""
    ideas, verdicts = {}, {}
    folder = os.path.join(root, IDEAS_DIR)
    for f in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        if f.endswith('.json'):
            d = json.load(open(os.path.join(folder, f), encoding='utf-8'))
            for i in d.get('ideas', []):
                ideas.setdefault(i['id'], dict(i, source=i.get('source', 'Claude Code prompts')))
            for k, v in (d.get('verdicts') or {}).items():
                if v.get('at', '') > verdicts.get(k, {}).get('at', ''):
                    verdicts[k] = v
    return list(ideas.values()), verdicts


def answers_of(root, map_id):
    try:
        return json.load(open(os.path.join(main_tree(root), '.clearmap', f'{map_id}.answers.json'), encoding='utf-8'))
    except (OSError, ValueError):
        return {}


def state(idea, verdicts, answers):
    a, v = answers.get(f'idea:{idea["id"]}') or {}, verdicts.get(idea['id']) or {}
    if a.get('answer') == 'no' or v.get('status') == 'dropped':
        return 'dropped'
    if v.get('status') == 'done':
        return 'done'
    if a.get('answer') == 'yes':
        return 'wanted'
    return v.get('status') if v.get('status') in ('partly', 'not') else 'unjudged'


def project(m, root, map_id, extra=()):
    """The ideas on the map (group `ideas`) and the questions it asks now (`m.questions`)."""
    ideas, verdicts = read_all(root)
    ideas += list(extra)
    answers = answers_of(root, map_id)
    today = datetime.now().date()
    m.questions = getattr(m, 'questions', [])
    about = {}
    for idea in ideas:
        eid = f'idea:{idea["id"]}'
        st, v = state(idea, verdicts, answers), verdicts.get(idea['id']) or {}
        props = {'state': STATUS[st][0], 'source': idea.get('source', ''), 'when': idea.get('at') or '?', 'why': v.get('why', ''),
                 'evidence': '; '.join(v.get('evidence') or []), 'next step': v.get('next', ''),
                 'size': {'S': 'hours', 'M': 'a day or two', 'L': 'a week or more'}.get(v.get('size'), '')}
        m.add(eid, 'idea', idea['title'], 'ideas', detail=idea.get('text') or None, props={k: x for k, x in props.items() if x},
              tags=[{'text': STATUS[st][0], 'color': STATUS[st][1]}])
        targets = [t for t in v.get('ids') or [] if t in m.entities]
        for t in targets:
            m.link(eid, t, 'about')
            about[t] = about.get(t, 0) + 1
        age = (today - datetime.fromisoformat(idea['at']).date()).days if idea.get('at') else 0
        if st in ('not', 'partly') and age >= ASK_AFTER:
            day = f'{int(idea["at"][8:10])}.{int(idea["at"][5:7])}'
            m.questions.append({'id': eid, 'ids': [eid] + targets[:3], 'at': idea['at'], 'source': idea.get('source'),
                                'text': f'We talked about this on {day}: {idea["title"]}. {"Only part of it" if st == "partly" else "It never"} got in. Still want it?',
                                'detail': ' '.join(x for x in (idea.get('text'), f'Claude: {v["why"]}' if v.get('why') else '',
                                                               f'Next step: {v["next"]}' if v.get('next') else '') if x) or None})
    # Every element an idea is about carries a chip, so its ideas are one click away.
    for t, n in about.items():
        m.entities[t]['tags'] = (m.entities[t].get('tags') or []) + [{'text': f'ideas {n}', 'color': '#3F78FF'}]


EXTRACT = """Below are prompts the owner of this repository wrote to Claude Code, numbered. Find the IDEAS in them: features,
content, rules or ways of working they want and that need real work. Not: one-off commands (push, run, check), questions,
praise, or things fully done within that prompt. Answer only with a JSON array:
[{"n": <prompt number>, "title": "<the idea, at most 90 characters, in the prompts' language>", "text": "<one sentence, at most 220 characters>"}].

"""
JUDGE = """Decide which ideas got into this project. EVIDENCE: commit subjects, changelog headings and the project map's
elements (id: label); then IDEAS, numbered. For each: "done" (in, as asked), "partly", "not" (no evidence), "dropped"
(decided against). Never "done" without evidence. Answer only with a JSON array:
[{"n": <number>, "status": "done|partly|not|dropped", "why": "<at most 150 characters, in the ideas' language>",
"evidence": ["<at most 3 short quotes>"], "ids": ["<map element ids the idea is about or would change, 2 to 8, most concrete first>"],
"next": "<the first concrete step to get it (further) in, at most 150 characters>", "size": "S|M|L (hours, a day or two, a week or more)"}].

"""


def evidence(root, labels):
    git = lambda *a: subprocess.run(['git', *a], cwd=root, capture_output=True, text=True, errors='replace').stdout
    lines = ['## Commits (60 days)'] + [s[:110] for s in git('log', '--since=60.days', '--format=%cs %s').splitlines()]
    for doc in ('CHANGELOG.md', 'DEVLOG.md'):
        if os.path.exists(os.path.join(root, doc)):
            lines += [f'## {doc}'] + [l.lstrip('# ')[:120] for l in open(os.path.join(root, doc), encoding='utf-8') if l.startswith('#')]
    return '\n'.join(lines + ['## Map elements'] + [f'{i}: {l}' for i, l in labels])


def batches(root, labels=(), extra=(), size=40):
    mine = load(root)
    new = [p for p in prompts(root) if p['pid'] not in set(mine['seen'])]
    if new:
        return [('extract', EXTRACT + '\n\n'.join(f'[{n}] ({p["at"]}) {p["text"]}' for n, p in enumerate(new[k:k + size], 1)),
                 [{'pid': p['pid'], 'at': p['at']} for p in new[k:k + size]]) for k in range(0, len(new), size)]
    ideas, verdicts = read_all(root)
    ideas += list(extra)
    old = (datetime.now(timezone.utc) - timedelta(days=REJUDGE)).isoformat()
    todo = [i for i in ideas if i['id'] not in verdicts or verdicts[i['id']].get('v', 1) < 2 or verdicts[i['id']].get('status') in ('not', 'partly') and verdicts[i['id']].get('at', '') < old]
    if not todo:
        return []
    ev = evidence(root, labels)
    return [('judge', JUDGE + 'EVIDENCE\n' + ev + '\n\nIDEAS\n' + '\n'.join(f'[{n}] ({i.get("at") or "?"}) {i["title"]}. {i.get("text", "")}'
             for n, i in enumerate(todo[k:k + size], 1)), [{'id': i['id']} for i in todo[k:k + size]]) for k in range(0, len(todo), size)]


def apply(root, stage, keys, answer):
    mine, now, got = load(root), datetime.now(timezone.utc).isoformat()[:19], 0
    for g in answer or []:
        n = int(g.get('n') or 0)
        if not 0 < n <= len(keys):
            continue
        k = keys[n - 1]
        if stage == 'extract' and g.get('title'):
            i = {'id': hid('chat', k['pid'], g['title']), 'title': str(g['title'])[:140], 'text': str(g.get('text', ''))[:300], 'at': k['at']}
            if i['id'] not in {x['id'] for x in mine['ideas']}:
                mine['ideas'].append(i)
                got += 1
        elif stage == 'judge' and g.get('status') in ('done', 'partly', 'not', 'dropped'):
            mine['verdicts'][k['id']] = {'status': g['status'], 'why': str(g.get('why', ''))[:200], 'at': now,
                                         'evidence': [str(x)[:160] for x in g.get('evidence') or []][:3], 'ids': [str(x) for x in g.get('ids') or []][:8],
                                         'next': str(g.get('next') or '')[:200], 'size': str(g.get('size') or '')[:1], 'v': 2}
            got += 1
    if stage == 'extract':
        mine['seen'] = sorted(set(mine['seen']) | {k['pid'] for k in keys})
    os.makedirs(os.path.join(root, IDEAS_DIR), exist_ok=True)
    with open(my_file(root), 'w', encoding='utf-8') as f:
        json.dump(dict(mine, updated=now), f, ensure_ascii=False, indent=1)
    return got


def parse(text):
    m = re.search(r'```(?:json)?\s*(.*?)```', text, re.S)
    return json.loads(m.group(1) if m else text[text.find('['):text.rfind(']') + 1])


def ask_claude(prompt):
    # A clean folder and no transcript of its own (it would be read back as the person's prompt).
    work = os.path.join(os.path.expanduser('~'), '.cache', 'clearmap-ideas')
    os.makedirs(work, exist_ok=True)
    r = subprocess.run(['claude', '-p', '--model', MODEL, '--tools', '', '--no-session-persistence', '--output-format', 'json'],
                       input=prompt, cwd=work, capture_output=True, text=True, timeout=900)
    d = json.loads(r.stdout or '{}')
    if r.returncode or d.get('is_error'):
        raise RuntimeError(f'claude -p: {(d.get("result") or r.stderr)[:300]}. Without the CLI: --prepare DIR, then --apply DIR')
    return parse(d.get('result', ''))


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('--judge', action='store_true')
    ap.add_argument('--prepare')
    ap.add_argument('--apply')
    a = ap.parse_args()
    root = os.getcwd()
    if a.judge:
        for _ in range(20):
            work = batches(root)
            if not work:
                break
            stage, text, keys = work[0]
            print(stage, apply(root, stage, keys, ask_claude(text)))
    elif a.prepare:
        work = batches(root)
        if work:
            os.makedirs(a.prepare, exist_ok=True)
            open(os.path.join(a.prepare, f'{work[0][0]}.txt'), 'w', encoding='utf-8').write(work[0][1])
            json.dump(work[0][2], open(os.path.join(a.prepare, f'{work[0][0]}.keys.json'), 'w'))
            print(f'{work[0][0]}: answer {a.prepare}/{work[0][0]}.txt into {a.prepare}/{work[0][0]}.answer.json, then --apply')
        else:
            print('Nothing waits.')
    elif a.apply:
        for stage in ('extract', 'judge'):
            ans = os.path.join(a.apply, f'{stage}.answer.json')
            if os.path.exists(ans):
                keys = json.load(open(os.path.join(a.apply, f'{stage}.keys.json')))
                print(stage, apply(root, stage, keys, parse(open(ans, encoding='utf-8').read())))
                os.remove(ans)
    else:
        ideas, verdicts = read_all(root)
        for i in ideas:
            print(f'{state(i, verdicts, {}):9} {i.get("at") or "?":10} {i["title"][:90]}')
