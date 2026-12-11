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


def add_usage(m):
    """Tokens of the Claude Code sessions in this repo over 7 days: per day, per skill, per hook, per ClearMap request."""
    from clearmap_kit import claude_usage
    try:
        p = claude_usage.summary(os.getcwd(), 7)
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
    m.add('stats:claude', 'stats', 'Claude Code usage', 'usage', detail=f'{k(p["tokens"])} tokens in 7 days', props=props)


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
    if not any(f.lower() == 'readme.md' for f in files):
        m.problem('info', 'docs', 'No README.md at the root', ['repo'])
    m.print(a.rev)


if __name__ == '__main__':
    main()
