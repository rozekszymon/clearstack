"""Performance of the Claude setup from the local Claude Code transcripts: tokens per session, per skill and per hook.

Reads ~/.claude/projects/<this repo>/*.jsonl (local, never in git) and keeps a cache per transcript in the temp
folder, so only new or grown transcripts are read again. `extra` adds other checkouts (a ClearMap worktree).
"""
import glob
import json
import os
import re
from collections import defaultdict
from datetime import datetime, timedelta, timezone


SECRET = re.compile(r'(tsk_|sk-|ghp_|gho_|github_pat_|xox[bp]-|AKIA)[A-Za-z0-9_\-]{8,}|(?i:(api[_-]?key|token|password|secret)\s*[:=]\s*\S+)')


def project_dir(root):
    key = re.sub(r'[^A-Za-z0-9]', '-', os.path.abspath(root))
    return os.path.join(os.path.expanduser('~'), '.claude', 'projects', key)


def tokens(u):
    return (u.get('input_tokens') or 0) + (u.get('cache_creation_input_tokens') or 0) + \
        (u.get('cache_read_input_tokens') or 0) + (u.get('output_tokens') or 0)


def read_transcript(path):
    """One transcript: its days, tokens, turns, prompts, and per skill and per hook what they cost."""
    seen = set()
    s = {'tokens': 0, 'output': 0, 'fresh': 0, 'turns': 0, 'prompts': 0, 'asks': [], 'start': None, 'end': None,
         'skills': defaultdict(lambda: {'uses': 0, 'tokens': 0, 'output': 0}),
         'hooks': defaultdict(lambda: {'runs': 0, 'ms': 0, 'max_ms': 0, 'failed': 0, 'chars': 0}),
         'days': defaultdict(int)}
    active = []  # skills loaded since the last prompt of the person
    prompt = None
    with open(path, encoding='utf-8', errors='replace') as f:
        for line in f:
            if not line.startswith('{'):
                continue
            head = line[:240]
            if '"type":"assistant"' not in line[:4000] and '"hook_' not in head and '"type":"user"' not in line[:600]:
                continue
            try:
                d = json.loads(line)
            except ValueError:
                continue
            ts = d.get('timestamp')
            if ts:
                s['start'] = s['start'] or ts
                s['end'] = ts
            a = d.get('attachment')
            if isinstance(a, dict) and str(a.get('type', '')).startswith('hook_'):
                h = s['hooks'][a.get('hookName') or a.get('hookEvent') or '?']
                ms = a.get('durationMs') or 0
                h['runs'] += 1
                h['ms'] += ms
                h['max_ms'] = max(h['max_ms'], ms)
                h['failed'] += 1 if (a.get('exitCode') or 0) != 0 or 'error' in a.get('type', '') else 0
                h['chars'] += len(str(a.get('content') or a.get('stdout') or ''))
                continue
            if d.get('type') == 'user':
                # A new prompt of the person (a new promptId) ends what the skills loaded before it are charged with.
                pid = d.get('promptId')
                if pid and pid != prompt:
                    prompt = pid
                    s['prompts'] += 1
                    active = []
                    c = (d.get('message') or {}).get('content')
                    text = c if isinstance(c, str) else ' '.join(x.get('text', '') for x in c or [] if isinstance(x, dict))
                    text = re.sub(r'^(\s*\[[^\]]*\]\s*)+', '', ' '.join(text.split()))  # drop the map's context lines
                    text = SECRET.sub('[hidden]', text)  # the map may be exported to HTML: never keys or tokens
                    s['asks'].append({'at': ts, 'text': text[:160], 'tokens': 0, 'fresh': 0, 'skills': []})
                continue
            if d.get('type') != 'assistant':
                continue
            m = d.get('message') or {}
            mid = m.get('id')
            for c in m.get('content') or []:
                if isinstance(c, dict) and c.get('type') == 'tool_use' and c.get('name') == 'Skill':
                    name = str((c.get('input') or {}).get('skill', '?')).split(':')[-1]
                    s['skills'][name]['uses'] += 1
                    if name not in active:
                        active.append(name)
            if mid in seen:
                continue
            seen.add(mid)
            u = m.get('usage') or {}
            t = tokens(u)
            s['tokens'] += t
            s['output'] += u.get('output_tokens') or 0
            s['fresh'] += (u.get('input_tokens') or 0) + (u.get('cache_creation_input_tokens') or 0)
            s['turns'] += 1
            if ts:
                s['days'][ts[:10]] += t
            fresh = (u.get('input_tokens') or 0) + (u.get('cache_creation_input_tokens') or 0) + (u.get('output_tokens') or 0)
            if s['asks']:
                s['asks'][-1]['tokens'] += t
                s['asks'][-1]['fresh'] += fresh
                s['asks'][-1]['skills'] = list(active)
            for name in active:
                s['skills'][name]['tokens'] += fresh
                s['skills'][name]['output'] += u.get('output_tokens') or 0
    s['skills'] = dict(s['skills'])
    s['hooks'] = dict(s['hooks'])
    s['days'] = dict(s['days'])
    return s


def collect(root, cache_path, extra=()):
    # The repo itself and ClearMap's live worktree (its agent's sessions are saved under the worktree's path).
    folders = [project_dir(root)] + [project_dir(p) for p in extra]
    try:
        cache = json.load(open(cache_path, encoding='utf-8'))
    except (OSError, ValueError):
        cache = {}
    out = {}
    live_paths = set()
    for i, folder in enumerate(folders):
        for path in glob.glob(os.path.join(folder, '*.jsonl')):
            live_paths.add(path) if i == 1 else None
    for path in [p for folder in folders for p in glob.glob(os.path.join(folder, '*.jsonl'))]:
        st = os.stat(path)
        key = os.path.basename(path)
        stamp = f'{st.st_size}:{int(st.st_mtime)}'
        if cache.get(key, {}).get('stamp') != stamp:
            cache[key] = {'stamp': stamp, 'data': read_transcript(path)}
        out[key] = cache[key]['data']
        out[key]['clearmap'] = path in live_paths
    try:
        os.makedirs(os.path.dirname(cache_path), exist_ok=True)
        json.dump(cache, open(cache_path, 'w', encoding='utf-8'))
    except OSError:
        pass
    return out


def summary(root, days=7, extra=()):
    """Totals for the last days: per skill, per hook, per day, and the heaviest sessions."""
    import tempfile
    cache = os.path.join(tempfile.gettempdir(), 'clearmap', re.sub(r'[^A-Za-z0-9]', '-', os.path.abspath(root)) + '_usage.json')
    sessions = collect(root, cache, extra)
    since = (datetime.now(timezone.utc) - timedelta(days=days)).strftime('%Y-%m-%d')
    skills = defaultdict(lambda: {'uses': 0, 'tokens': 0, 'output': 0, 'sessions': 0})
    hooks = defaultdict(lambda: {'runs': 0, 'ms': 0, 'max_ms': 0, 'failed': 0, 'chars': 0})
    per_day = defaultdict(int)
    heavy = []
    clear = []
    for key, s in sessions.items():
        if not s['end'] or s['end'][:10] < since:
            continue
        for d, t in s['days'].items():
            if d >= since:
                per_day[d] += t
        for n, k in s['skills'].items():
            for f in ('uses', 'tokens', 'output'):
                skills[n][f] += k[f]
            skills[n]['sessions'] += 1
        for n, h in s['hooks'].items():
            for f in ('runs', 'ms', 'failed', 'chars'):
                hooks[n][f] += h[f]
            hooks[n]['max_ms'] = max(hooks[n]['max_ms'], h['max_ms'])
        if s.get('clearmap'):
            clear += [dict(a, session=key[:8]) for a in s.get('asks', []) if a['at'] and a['at'][:10] >= since]
        heavy.append((s['tokens'], key[:8], s['turns'], s['prompts'], s['start'], s['end']))
    heavy.sort(reverse=True)
    return {'days': days, 'since': since, 'skills': dict(skills), 'hooks': dict(hooks), 'per_day': dict(sorted(per_day.items())),
            'sessions': len(heavy), 'tokens': sum(h[0] for h in heavy), 'heavy': heavy[:10],
            'clearmap': sorted(clear, key=lambda a: a['at'], reverse=True)[:30]}
