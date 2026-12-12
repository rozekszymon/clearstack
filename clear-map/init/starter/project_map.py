"""Starter ClearMap map: folders, their files and the docs. A placeholder until the agent builds the real map
(see .clearmap/INIT_PROMPT.md). Read-only.

  python .clearmap/project_map.py               the working tree
  python .clearmap/project_map.py --rev <sha>   any commit (for the comparator)
"""
import argparse
import os
import sys
from collections import Counter

sys.dont_write_bytecode = True  # read-only: no __pycache__ in the repo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clearmap_kit import Map, Source  # noqa: E402

MEDIA = ('.png', '.jpg', '.jpeg', '.gif', '.mp4')


def n_(n, word):
    return f'{n} {word}' + ('' if n == 1 else 's')


def add_usage(m):
    """Tokens of the Claude Code sessions in this repo over 7 days: per day, per skill, per hook, per computer, and what
    each commit that changed a skill did to the cost of one use."""
    from clearmap_kit import claude_usage
    try:
        sessions = claude_usage.all_sessions(os.getcwd())
        p = claude_usage.summary(os.getcwd(), 7, sessions)
        hist = claude_usage.versions(os.getcwd(), sessions)
    except Exception as e:
        return m.problem('info', 'usage', f'transcripts not read: {e}')
    if not p['sessions']:
        return
    k = lambda n: f'{n / 1e6:.1f}M' if n >= 1e6 else f'{n / 1000:.0f}k'
    props = {'sessions': p['sessions'], 'tokens': k(p['tokens'])}
    props.update({f'day {d}': k(t) for d, t in p['per_day'].items()})
    for n, s in sorted(p['skills'].items(), key=lambda x: -x[1]['tokens']):
        props[f'skill {n}'] = f'{s["uses"]} uses, {k(s["tokens"])} after loading, {k(s["tokens"] / max(1, s["uses"]))} a use'
    for n, h in p['hooks'].items():
        props[f'hook {n}'] = f'{h["runs"]} runs, {h["ms"] / max(1, h["runs"]):.0f} ms on average, {h["max_ms"]} ms at most'
    for c, x in sorted(p.get('machines', {}).items()):
        props[f'computer {c}'] = f'{n_(x["sessions"], "session")}, {k(x["tokens"])}, last {x["last"][:16].replace("T", " ")}'
    changes = sorted(((v['at'], n, v) for n, vs in hist.items() for v in vs if v['change'] is not None), reverse=True)
    for at, n, v in changes[:10]:
        few = ' (few uses, rough)' if v['uses'] < 3 else ''
        props[f'skill change {at[:10]} {n}'] = (f'SKILL.md ~{v["tokens"]} tok., {n_(v["uses"], "use")}, {k(v["per_use"])} a use, '
                                                f'{v["change"]:+.0%} vs {v["compared_to"]}{few}: {v["subject"][:80]}')
        if v['change'] > 0.25 and v['uses'] >= 3:
            m.problem('warn', 'usage', f'{n}: after {v["sha"][:8]} ({at[:10]}) a use costs {v["change"]:+.0%} tokens', ['stats:claude'])
    m.add('stats:claude', 'stats', 'Claude Code usage', 'usage', detail=f'{k(p["tokens"])} tokens in 7 days', props=props)
    add_work(m, sessions)


def add_work(m, sessions):
    """Tokens of the work on every element (the `usage` field ClearMap shows as a chip and in the panel): each prompt
    counts in full for every folder and doc whose files it read or changed, and for the element selected in the chat."""
    work = {}
    for s in sessions.values():
        for w in s.get('work', []):
            hit = {i for i in w.get('ids', []) if i in m.entities}
            for f in w.get('files', []):
                hit |= {i for i in (f'doc:{f}', f'dir:{f.split("/")[0]}' if '/' in f else 'repo') if i in m.entities}
            for i in hit:
                x = work.setdefault(i, {'prompts': 0, 'fresh': 0, 'tokens': 0, 'last': ''})
                x['prompts'] += 1
                x['fresh'] += w['fresh']
                x['tokens'] += w['tokens']
                x['last'] = max(x['last'], (w.get('at') or '')[:16].replace('T', ' '))
    for i, x in work.items():
        m.entities[i]['usage'] = x


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--rev')
    a = ap.parse_args()
    src, m = Source(os.getcwd(), a.rev), Map()
    files = [f for f in src.files() if not f.startswith('.clearmap/')]
    m.add('repo', 'repo', os.path.basename(os.getcwd()), 'code', detail=f'{len(files)} files')
    tops = Counter(f.split('/')[0] for f in files if '/' in f)
    for top, n in tops.most_common(40):
        inside = [f for f in files if f.startswith(top + '/')]
        langs = Counter(os.path.splitext(f)[1] or '(none)' for f in inside).most_common(4)
        pics = [f for f in inside if f.lower().endswith(MEDIA)][:12]
        m.add(f'dir:{top}', 'folder', top, 'code', detail=f'{n} files',
              props={'kinds': ', '.join(f'{e} {c}' for e, c in langs)}, thumb=next((p for p in pics if not p.endswith('.mp4')), None), media=pics)
        m.link('repo', f'dir:{top}', 'contains')
    for doc in [f for f in files if f.lower().endswith('.md')][:60]:
        m.add(f'doc:{doc}', 'doc', os.path.basename(doc), 'docs', detail=doc, props={'start': (src.read(doc) or '')[:600]})
        top = doc.split('/')[0]
        m.link(f'dir:{top}' if f'dir:{top}' in m.entities else 'repo', f'doc:{doc}', 'documents')
    if not a.rev:
        add_usage(m)
        # Ideas from the person's prompts to Claude Code, whether they got in, and questions about the rest.
        from clearmap_kit import ideas
        ideas.project(m, os.getcwd(), 'project')
    if not any(f.lower() == 'readme.md' for f in files):
        m.problem('info', 'docs', 'No README.md at the root', ['repo'])
    m.print(a.rev)


if __name__ == '__main__':
    main()
