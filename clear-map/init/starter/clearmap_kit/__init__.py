"""Small kit for ClearMap extractors: read the repo (working tree or any commit) and build the map document."""
import json
import os
import subprocess
import sys


class Source:
    """Files of the repo at one point: the working tree (rev=None) or a commit, read-only."""

    def __init__(self, root, rev=None):
        self.root, self.rev, self._files, self._cache, self._batch = root, rev, None, {}, None

    def files(self):
        if self._files is None:
            cmd = ['git', 'ls-tree', '-r', '--name-only', '-z', self.rev] if self.rev else \
                ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard']
            out = subprocess.run(cmd, cwd=self.root, capture_output=True, check=True).stdout.decode('utf-8')
            self._files = [f for f in out.split('\0') if f and (self.rev or os.path.exists(os.path.join(self.root, f)))]
        return self._files

    def glob(self, prefix='', suffix=''):
        return [f for f in self.files() if f.startswith(prefix) and f.endswith(suffix)]

    def exists(self, path):
        return path in set(self.files()) if self.rev else os.path.exists(os.path.join(self.root, path))

    def read(self, path):
        if path not in self._cache:
            data = self._cat(f'{self.rev}:{path}') if self.rev else self._disk(path)
            self._cache[path] = data.decode('utf-8', 'replace') if data is not None else None
        return self._cache[path]

    def _disk(self, path):
        try:
            with open(os.path.join(self.root, path), 'rb') as fh:
                return fh.read()
        except OSError:
            return None

    def _cat(self, spec):
        if self._batch is None:
            self._batch = subprocess.Popen(['git', 'cat-file', '--batch'], cwd=self.root, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self._batch.stdin.write(spec.encode('utf-8') + b'\n')
        self._batch.stdin.flush()
        header = self._batch.stdout.readline().decode()
        if header.endswith('missing\n'):
            return None
        data = self._batch.stdout.read(int(header.split()[2]))
        self._batch.stdout.read(1)
        return data


class Map:
    """The graph ClearMap draws: entities, relationships and problems."""

    def __init__(self):
        self.entities, self.relationships, self.problems = {}, [], []

    def add(self, id, kind, label, group, detail=None, props=None, thumb=None, media=None, **extra):
        self.entities[id] = dict(id=id, kind=kind, label=label, group=group, detail=detail,
                                 props={k: v for k, v in (props or {}).items() if v not in (None, '', [])},
                                 thumb=thumb, media=media or [], **extra)
        return self.entities[id]

    def link(self, a, b, kind, label=None):
        self.relationships.append({'id': f'{a} {kind} {b}', 'from': a, 'to': b, 'kind': kind, 'label': label or kind})

    def problem(self, severity, area, text, ids=()):
        self.problems.append({'severity': severity, 'area': area, 'text': text, 'ids': list(ids)})

    def print(self, rev=None):
        known, seen, rels = set(self.entities), set(), []
        for r in self.relationships:
            if r['from'] in known and r['to'] in known and r['id'] not in seen:
                seen.add(r['id'])
                rels.append(r)
        sys.stdout.reconfigure(encoding='utf-8')
        json.dump({'entities': list(self.entities.values()), 'relationships': rels, 'problems': self.problems, 'questions': getattr(self, 'questions', []), 'rev': rev},
                  sys.stdout, ensure_ascii=False)
