"""Performance of the Claude setup from the local Claude Code transcripts: tokens per session, per skill and per hook.

Reads ~/.claude/projects/<this repo>/*.jsonl (local, never in git) and keeps a cache per transcript in the temp
folder, so only new or grown transcripts are read again. `extra` adds other checkouts (a ClearMap worktree).

Each use of a skill is kept with its time, so the map can say what a skill cost per use before and after each commit
that changed it (skill_history, versions; skills in .claude/skills/<name>/SKILL.md). Each prompt keeps the repo files
Claude read or changed and the map element selected in the ClearMap chat, so the map can say what the work on any
element cost (`work`).

Several computers (opt in: create .clearmap/perf/): every computer then writes its own numbers, without any prompt
text, to .clearmap/perf/<computer>.json; commit that file and the map on each computer counts the sessions of all.

  python .clearmap/clearmap_kit/claude_usage.py [repo]            write this computer's file (if opted in), print versions
  python .clearmap/clearmap_kit/claude_usage.py [repo] --export   only write this computer's file
"""
import glob
import json
import os
import platform
import re
import socket
import subprocess
from collections import defaultdict
from datetime import datetime, timedelta, timezone


SECRET = re.compile(r'(tsk_|sk-|ghp_|gho_|github_pat_|xox[bp]-|AKIA)[A-Za-z0-9_\-]{8,}|(?i:(api[_-]?key|token|password|secret)\s*[:=]\s*\S+)')


def project_dir(root):
    key = re.sub(r'[^A-Za-z0-9]', '-', os.path.abspath(root))
    return os.path.join(os.path.expanduser('~'), '.claude', 'projects', key)


def tokens(u):
    return (u.get('input_tokens') or 0) + (u.get('cache_creation_input_tokens') or 0) + \
        (u.get('cache_read_input_tokens') or 0) + (u.get('output_tokens') or 0)


SELECTED = re.compile(r'\[Selected on the map: [^\]]*?\(id ([^)\]]+)\)\]')
FILE_TOOLS = {'Read': 'file_path', 'Edit': 'file_path', 'MultiEdit': 'file_path', 'Write': 'file_path', 'NotebookEdit': 'notebook_path'}


class Paths:
    """Absolute paths from any computer or worktree to repo paths: the longest tail that is a file of the repo. Paths in
    the inbox (outside git) keep their entry folder. Anything else (temp files, other repos) is dropped."""

    def __init__(self, root):
        out = subprocess.run(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], cwd=root,
                             capture_output=True).stdout.decode('utf-8', 'replace')
        self.files = set(f for f in out.split('\0') if f)

    def __call__(self, p):
        p = str(p).replace('\\', '/')
        m = re.search(r'(?:^|/)(inbox/[^/]+)/', p)
        if m:
            return m.group(1)
        parts = p.split('/')
        for i in range(len(parts)):
            tail = '/'.join(parts[i:])
            if tail in self.files:
                return tail
        return None


def read_transcript(path, paths=None):
    """One transcript: its days, tokens, turns, prompts, and per skill and per hook what they cost; per prompt also the
    repo files Claude read or changed and the map element that was selected (for tokens per map element)."""
    seen = set()
    s = {'tokens': 0, 'output': 0, 'fresh': 0, 'turns': 0, 'prompts': 0, 'asks': [], 'start': None, 'end': None,
         'skills': defaultdict(lambda: {'uses': 0, 'tokens': 0, 'output': 0}),
         'hooks': defaultdict(lambda: {'runs': 0, 'ms': 0, 'max_ms': 0, 'failed': 0, 'chars': 0}),
         'days': defaultdict(int), 'uses': [], 'work': []}
    active = []  # skills loaded since the last prompt of the person
    open_uses = []  # this prompt's uses of skills, charged with what the answers after the load cost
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
                    open_uses = []
                    c = (d.get('message') or {}).get('content')
                    text = c if isinstance(c, str) else ' '.join(x.get('text', '') for x in c or [] if isinstance(x, dict))
                    s['work'].append({'at': ts, 'fresh': 0, 'tokens': 0, 'files': [], 'ids': sorted(set(SELECTED.findall(text)))})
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
                    use = {'skill': name, 'at': ts, 'fresh': 0, 'output': 0, 'turns': 0, 'mid': mid}
                    s['uses'].append(use)
                    open_uses.append(use)
                if paths and isinstance(c, dict) and c.get('type') == 'tool_use' and c.get('name') in FILE_TOOLS and s['work']:
                    f = paths((c.get('input') or {}).get(FILE_TOOLS[c['name']], ''))
                    if f and f not in s['work'][-1]['files']:
                        s['work'][-1]['files'].append(f)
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
            if s['work']:
                s['work'][-1]['fresh'] += fresh
                s['work'][-1]['tokens'] += t
            for use in open_uses:
                if use['mid'] != mid:  # the answer that loads the skill was paid before the skill was read
                    use['fresh'] += fresh
                    use['output'] += u.get('output_tokens') or 0
                    use['turns'] += 1
    for use in s['uses']:
        use.pop('mid', None)
    s['work'] = [w for w in s['work'] if (w['files'] or w['ids']) and w['fresh']]
    s['skills'] = dict(s['skills'])
    s['hooks'] = dict(s['hooks'])
    s['days'] = dict(s['days'])
    return s


CACHE_VERSION = 3  # bump when read_transcript keeps something new, so old cache entries are read again


def collect(root, cache_path, extra=()):
    # The repo itself and other checkouts of it (a ClearMap worktree saves its agent's sessions under its own path).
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
    paths = None
    for path in [p for folder in folders for p in glob.glob(os.path.join(folder, '*.jsonl'))]:
        st = os.stat(path)
        key = os.path.basename(path)
        stamp = f'{CACHE_VERSION}:{st.st_size}:{int(st.st_mtime)}'
        if cache.get(key, {}).get('stamp') != stamp:
            paths = paths or Paths(root)
            cache[key] = {'stamp': stamp, 'data': read_transcript(path, paths)}
        out[key] = cache[key]['data']
        out[key]['clearmap'] = path in live_paths
    try:
        os.makedirs(os.path.dirname(cache_path), exist_ok=True)
        json.dump(cache, open(cache_path, 'w', encoding='utf-8'))
    except OSError:
        pass
    return out


PERF_DIR = os.path.join('.clearmap', 'perf')
KEEP_DAYS = 60  # what a computer's file keeps; transcripts themselves live about 30 days


def machine():
    """A short, stable name of this computer: mac-<host>, windows-<host>."""
    host = re.sub(r'[^a-z0-9]+', '-', socket.gethostname().split('.')[0].lower()).strip('-') or 'host'
    return f'{platform.system().lower().replace("darwin", "mac")}-{host}'


def export(root, sessions):
    """This computer's sessions without any prompt text, to .clearmap/perf/<computer>.json, only when the project opted
    in (the folder exists). Written only when it changed, so git shows it modified only when there is something new."""
    if not os.path.isdir(os.path.join(root, PERF_DIR)):
        return None
    since = (datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)).strftime('%Y-%m-%d')
    keep = {}
    for key, s in sorted(sessions.items()):
        if not s.get('end') or s['end'][:10] < since:
            continue
        keep[key] = {k: v for k, v in s.items() if k not in ('asks', 'clearmap')}
        keep[key]['clearmap_asks'] = [{'at': a['at'], 'tokens': a['tokens'], 'fresh': a['fresh'], 'skills': a['skills']}
                                      for a in s.get('asks', [])] if s.get('clearmap') else []
    path = os.path.join(root, PERF_DIR, machine() + '.json')
    text = json.dumps({'machine': machine(), 'sessions': keep}, ensure_ascii=False, sort_keys=True, indent=0)
    try:
        old = open(path, encoding='utf-8').read()
    except OSError:
        old = None
    if old != text:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)
    return path


def other_machines(root):
    """Sessions the other computers sent through git, keyed like local ones, each marked with its computer."""
    out = {}
    me = machine()
    for path in sorted(glob.glob(os.path.join(root, PERF_DIR, '*.json'))):
        try:
            d = json.load(open(path, encoding='utf-8'))
        except (OSError, ValueError):
            continue
        if d.get('machine') == me:
            continue
        for key, s in (d.get('sessions') or {}).items():
            s = dict(s, machine=d.get('machine', os.path.basename(path)[:-5]))
            s['asks'] = [dict(a, text='(from another computer)') for a in s.pop('clearmap_asks', [])]
            s['clearmap'] = bool(s['asks'])
            out[key] = s
    return out


def all_sessions(root, write=True, extra=()):
    import tempfile
    cache = os.path.join(tempfile.gettempdir(), 'clearmap', re.sub(r'[^A-Za-z0-9]', '-', os.path.abspath(root)) + '_usage.json')
    local = collect(root, cache, extra)
    if write:
        try:
            export(root, local)
        except OSError:
            pass
    me = machine()
    sessions = {k: dict(s, machine=me) for k, s in local.items()}
    for k, s in other_machines(root).items():
        sessions.setdefault(k, s)
    return sessions


def parse_time(t):
    return datetime.fromisoformat(t.replace('Z', '+00:00')).astimezone(timezone.utc)


def skill_history(root):
    """Every commit that changed a skill, oldest first: {skill: [{sha, at, subject, tokens}]}, plus old names -> new
    names from renames (old-name -> new-name), so uses under the old name count for the new skill."""
    out = subprocess.run(['git', 'log', '--reverse', '-M', '--format=@%H|%cI|%s', '--name-status', '--', '.claude/skills'],
                         cwd=root, capture_output=True, text=True, encoding='utf-8', errors='replace').stdout
    hist, alias, sha = defaultdict(list), {}, None
    for line in out.splitlines():
        if line.startswith('@'):
            sha, at, subject = (line[1:].split('|', 2) + ['', ''])[:3]
            continue
        parts = line.split('\t')
        if len(parts) < 2 or not sha:
            continue
        paths = parts[1:]
        if parts[0].startswith('R') and len(paths) == 2:
            a, b = (p.split('/')[2] if p.count('/') >= 3 else None for p in paths)
            if a and b and a != b:
                alias[a] = b
        name = paths[-1].split('/')[2] if paths[-1].count('/') >= 3 else None
        if name and (not hist[name] or hist[name][-1]['sha'] != sha):
            hist[name].append({'sha': sha, 'at': at, 'subject': subject, 'deleted': parts[0] == 'D'})
    # Size of SKILL.md at every version, in one git process (bytes / 4 is near enough to tokens).
    asks = [(n, v) for n, vs in hist.items() for v in vs]
    query = ''.join(f'{v["sha"]}:.claude/skills/{n}/SKILL.md\n' for n, v in asks)
    sizes = subprocess.run(['git', 'cat-file', '--batch-check=%(objectsize)'], cwd=root, input=query,
                           capture_output=True, text=True).stdout.splitlines()
    for (n, v), size in zip(asks, sizes):
        v['tokens'] = int(size) // 4 if size.strip().isdigit() else None
    for old, new in list(alias.items()):  # follow chains of renames to the last name
        seen = {old}
        while new in alias and new not in seen:
            seen.add(new)
            new = alias[new]
        alias[old] = new
    return dict(hist), alias


def versions(root, sessions=None):
    """For every skill: its versions (one per commit that changed it) with the uses that ran on each and what they cost.
    A use belongs to the last commit before it; uses before the first commit in git's view go to that first version."""
    sessions = sessions if sessions is not None else all_sessions(root)
    hist, alias = skill_history(root)
    uses = defaultdict(list)
    for s in sessions.values():
        for u in s.get('uses', []):
            if u.get('at'):
                uses[alias.get(u['skill'], u['skill'])].append(u)
    merged = defaultdict(list)  # a skill's history includes the commits made under its old names
    for name, vs in hist.items():
        merged[alias.get(name, name)] += [dict(v, name=name) for v in vs]
    out = {}
    for name, vs in merged.items():
        vs = sorted((dict(v, uses=0, fresh=0, output=0, turns=0) for v in vs), key=lambda v: parse_time(v['at']))
        times = [parse_time(v['at']) for v in vs]
        for u in uses.get(name, []):
            t = parse_time(u['at'])
            i = max([j for j, vt in enumerate(times) if vt <= t] or [0])
            v = vs[i]
            v['uses'] += 1
            v['fresh'] += u['fresh']
            v['output'] += u['output']
            v['turns'] += u['turns']
        prev = None
        for v in vs:
            v['per_use'] = v['fresh'] / v['uses'] if v['uses'] else None
            v['change'] = (v['per_use'] / prev['per_use'] - 1) if (v['per_use'] and prev and prev['per_use']) else None
            v['compared_to'] = prev['sha'][:8] if prev and v['change'] is not None else None
            if v['uses']:
                prev = v
        out[name] = vs
    return out


def summary(root, days=7, sessions=None, extra=()):
    """Totals for the last days: per skill, per hook, per day, per computer, and the heaviest sessions."""
    sessions = sessions if sessions is not None else all_sessions(root, extra=extra)
    since = (datetime.now(timezone.utc) - timedelta(days=days)).strftime('%Y-%m-%d')
    skills = defaultdict(lambda: {'uses': 0, 'tokens': 0, 'output': 0, 'sessions': 0})
    hooks = defaultdict(lambda: {'runs': 0, 'ms': 0, 'max_ms': 0, 'failed': 0, 'chars': 0})
    per_day = defaultdict(int)
    per_machine = defaultdict(lambda: {'sessions': 0, 'tokens': 0, 'last': ''})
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
        pm = per_machine[s.get('machine', '?')]
        pm['sessions'] += 1
        pm['tokens'] += s['tokens']
        pm['last'] = max(pm['last'], s['end'])
    heavy.sort(reverse=True)
    return {'days': days, 'since': since, 'skills': dict(skills), 'hooks': dict(hooks), 'per_day': dict(sorted(per_day.items())),
            'sessions': len(heavy), 'tokens': sum(h[0] for h in heavy), 'heavy': heavy[:10],
            'clearmap': sorted(clear, key=lambda a: a['at'], reverse=True)[:30], 'machines': dict(per_machine)}


if __name__ == '__main__':
    import sys
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    here = os.path.abspath(args[0] if args else os.getcwd())
    sess = all_sessions(here)
    if '--export' in sys.argv:
        sys.exit(0)
    shared = os.path.isdir(os.path.join(here, PERF_DIR))
    print(f'{machine()}: {len(sess)} session' + ('' if len(sess) == 1 else 's')
          + (f', written to {PERF_DIR}/{machine()}.json' if shared else f' (create {PERF_DIR}/ to share across computers)'))
    for name, vs in sorted(versions(here, sess).items()):
        if not any(v['uses'] for v in vs):
            continue
        print(name)
        for v in vs[-6:]:
            ch = f' ({v["change"]:+.0%} vs {v["compared_to"]})' if v['change'] is not None else ''
            per = f'{v["per_use"] / 1000:.0f}k a use' if v['per_use'] else 'no uses'
            print(f'  {v["at"][:10]} {v["sha"][:8]} SKILL.md ~{v["tokens"]} tok. · {v["uses"]} use{"" if v["uses"] == 1 else "s"} · {per}{ch} · {v["subject"][:70]}')
