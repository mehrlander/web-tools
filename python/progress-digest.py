#!/usr/bin/env python3
"""What moved in a window of days, by program: a progress digest.

    python3 python/progress-digest.py --day 2026-12-02             # Markdown to stdout
    python3 python/progress-digest.py --week 2026-W49 --json       # JSON to stdout
    python3 python/progress-digest.py --day 2026-12-02 --program sessions
    python3 python/progress-digest.py --day 2026-12-02 --write     # into web-tools-private progress/
    python3 python/progress-digest.py --backfill 7 --write         # the last seven days, and their weeks

A window is a day or an ISO week in the owner's time zone (America/Los_Angeles).
The digest gathers, for that window:

  pull requests     opened or merged in web-tools and web-tools-private (gh api)
  tasks             tracker/tasks/*.md opened or closed, and their dated log lines
  inquiries         inquiries/*.md opened or closed, and their dated log lines
  user calls        user-calls/*.json filed (created) or answered (closed.at)
  notes             notes/notes.jsonl entries; a note about a program's README is a charter note

ATTRIBUTION to a program, from the `programs` in web-tools' and web-tools-private's
.web-tools.json, by any of:
  a watched path    a pull request's changed file, a user call's file, or a note's
                    subject under the program's `watches` (read by
                    skills/programs/watches.py, so in either repository) or its
                    own folder (`path`, in the declaring repository);
  a session         the program's standing session id, or a worker session whose
                    opening ask names that id (session records in web-tools-private
                    sessions/YYYY/MM/), as a commit's Claude-Session trailer, a task's
                    `session`, an inquiry's `lead`, or a user call's `session` short id;
  a key             an inquiry's `program:`; a note author `claude/<program>-standing`;
  a charter         a note's subject at an earlier address of the program's charter:
                    under a folder `formerly` names, or in web-tools for a program
                    declared in web-tools-private (watches.charters).
An item may belong to several programs, or to none ("unattributed"). Each item
lists the reasons it was attributed, so a reader can check the join.

--write puts <private>/progress/daily/YYYY-MM-DD.{md,json} and
<private>/progress/weekly/YYYY-Www.{md,json}, then rewrites
<private>/progress/index.json, the list the Program view's Progress tab reads.
Without --program the files cover every program; a per-program file is not written.

--offline skips GitHub (no pull requests); --prs FILE reads pull requests from a
JSON list instead (the shape `fetch_prs` returns), for tests and reruns;
--save-prs FILE keeps what GitHub returned for such a rerun.
"""
import argparse
import datetime as dt
import glob
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'skills', 'programs'))
import watches  # noqa: E402  (skills/programs/watches.py, a declaration's watched paths)
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'skills', 'inquiries'))
import inquiry_text  # noqa: E402  (skills/inquiries/inquiry_text.py, a record's Markdown or JSON)

TZ = ZoneInfo('America/Los_Angeles')
REPOS = ['mehrlander/web-tools', 'mehrlander/web-tools-private']
HUB = 'mehrlander/web-tools'
PRIVATE = 'mehrlander/web-tools-private'
SESSION_RE = re.compile(r'session_[0-9A-Za-z]{20,}')
KINDS = [
    ('pr-merged', 'Pull requests merged'),
    ('pr-opened', 'Pull requests opened'),
    ('task-opened', 'Tasks opened'),
    ('task-closed', 'Tasks closed'),
    ('inquiry-opened', 'Inquiries opened'),
    ('inquiry-closed', 'Inquiries closed'),
    ('inquiry-log', 'Inquiry log entries'),
    ('task-log', 'Task log entries'),
    ('call-filed', 'User calls filed'),
    ('call-answered', 'User calls answered'),
    ('charter-note', 'Charter notes'),
    ('note', 'Notes'),
]
KIND_LABEL = dict(KINDS)


# ── Windows ──────────────────────────────────────────────────────────────────

def day_window(day):
    d = dt.date.fromisoformat(day)
    start = dt.datetime.combine(d, dt.time(), TZ)
    return {'kind': 'day', 'label': d.isoformat(), 'first': d.isoformat(), 'last': d.isoformat(),
            'start': start, 'end': start + dt.timedelta(days=1)}


def week_window(week):
    m = re.fullmatch(r'(\d{4})-W(\d{2})', week)
    if not m:
        raise SystemExit(f'--week takes YYYY-Www, not {week!r}')
    monday = dt.date.fromisocalendar(int(m[1]), int(m[2]), 1)
    start = dt.datetime.combine(monday, dt.time(), TZ)
    return {'kind': 'week', 'label': f'{m[1]}-W{m[2]}', 'first': monday.isoformat(),
            'last': (monday + dt.timedelta(days=6)).isoformat(),
            'start': start, 'end': start + dt.timedelta(days=7)}


def week_of(day):
    y, w, _ = dt.date.fromisoformat(day).isocalendar()
    return f'{y}-W{w:02d}'


def parse_at(s):
    """An ISO timestamp, or a bare date read as noon in the owner's zone."""
    if not s:
        return None
    s = str(s).strip()
    if re.fullmatch(r'\d{4}-\d{2}-\d{2}', s):
        return dt.datetime.combine(dt.date.fromisoformat(s), dt.time(12), TZ)
    try:
        t = dt.datetime.fromisoformat(s.replace('Z', '+00:00'))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)


def within(w, at):
    t = parse_at(at) if isinstance(at, str) else at
    return bool(t) and w['start'] <= t < w['end']


def in_days(w, day):
    return bool(day) and w['first'] <= day <= w['last']


# ── Programs and sessions ────────────────────────────────────────────────────

def load_programs(hub, private=None):
    """The programs web-tools (`hub`) and web-tools-private (`private`) declare,
    each with its watched (repo, path) pairs and its folder in the declaring repo."""
    out = []
    for root, repo in ((hub, HUB), (private, PRIVATE)):
        if not root:
            continue
        try:
            with open(os.path.join(root, '.web-tools.json')) as f:
                cfg = json.load(f)
        except FileNotFoundError:
            print(f'progress-digest: {repo} has no .web-tools.json, so no program of its own', file=sys.stderr)
            continue
        except ValueError as e:
            raise RuntimeError(f'{repo} .web-tools.json does not parse, and every item would read as unattributed: {e}') from None
        for p in cfg.get('programs') or []:
            pairs = watches.watched(p, repo)
            if p.get('path'):
                pairs.append((repo, p['path'].rstrip('/') + '/'))
            out.append({'name': p['name'], 'label': p.get('label') or p['name'], 'emoji': p.get('emoji', ''),
                        'session': p.get('session', ''), 'paths': pairs, 'repo': repo,
                        'charter': (p['path'].rstrip('/') + '/README.md') if p.get('path') else '',
                        'charters': watches.charters(p, repo)})
    return out


def watched(prog, repo, path):
    return watches.match(prog['paths'], repo, path.lstrip('/')) is not None


def load_sessions(private, programs):
    """session id -> program name, and short id -> session id, from the session records.

    A standing session maps to its program. A worker whose opening ask names a
    standing session's id maps to that program too."""
    standing = {p['session']: p['name'] for p in programs if p.get('session')}
    by_session, short_to_session = dict(standing), {}
    # A record runs to megabytes; the keys needed sit in its first lines.
    for f in glob.glob(os.path.join(private, 'sessions', '20*', '*', '*.json')):
        try:
            with open(f, encoding='utf-8', errors='replace') as fh:
                head = fh.read(65536)
        except OSError:
            continue
        sid = re.search(r'"agent_session":\s*"[^"]*?(session_[0-9A-Za-z]{20,})', head)
        if not sid:
            continue
        sid = sid[1]
        short = re.search(r'"short":\s*"([^"]+)"', head)
        if short:
            short_to_session[short[1]] = sid
        if sid in by_session:
            continue
        at = head.find('"opening_ask"')
        ask = head[at:at + 3000] if at >= 0 else ''
        named = [standing[s] for s in SESSION_RE.findall(ask) if s in standing]
        if named:
            by_session[sid] = named[0]
    return by_session, short_to_session


class Attributor:
    def __init__(self, programs, by_session, short_to_session):
        self.programs = programs
        self.by_session = by_session
        self.short_to_session = short_to_session
        self.names = {p['name'] for p in programs}

    def paths(self, paths, repo=HUB):
        hits = {}
        for p in self.programs:
            for path in paths:
                if watched(p, repo, path):
                    hits.setdefault(p['name'], f'watches {path}' if repo == HUB else f'watches {repo}:{path}')
                    break
        return hits

    def sessions(self, ids):
        hits = {}
        for s in ids:
            s = self.short_to_session.get(s, s)
            name = self.by_session.get(s)
            if name:
                kind = 'standing session' if any(p['session'] == s for p in self.programs) else 'worker of standing session'
                hits.setdefault(name, f'{kind} {s}')
        return hits

    def key(self, name, why):
        return {name: why} if name in self.names else {}


def merge(*hits):
    out = {}
    for h in hits:
        for k, v in h.items():
            out.setdefault(k, []).append(v)
    return out


# ── Sources ──────────────────────────────────────────────────────────────────

def gh(path, tries=3):
    """One GitHub read. A dropped call or a 5xx is asked again; a refusal is not."""
    for left in range(tries - 1, -1, -1):
        try:
            r = subprocess.run(['gh', 'api', path], capture_output=True, text=True, timeout=60)
            why = r.stderr.strip()
        except subprocess.TimeoutExpired:
            r, why = None, 'no answer in 60 seconds'
        if r and not r.returncode:
            return json.loads(r.stdout)
        if not left or re.search(r'HTTP 4\d\d', why):
            raise RuntimeError(f'gh api {path}: {why}')


def paged(path):
    """Every row of a list GitHub answers 100 at a time."""
    rows, page = [], 1
    while True:
        got = gh(f'{path}?per_page=100&page={page}')
        rows += got
        if len(got) < 100:
            return rows
        page += 1


# Past this many changed files GitHub's list stops, so a program watching a
# later one goes unnamed.
FILES_LISTED = 3000


def fetch_prs(since):
    """Pull requests created or merged at or after `since`, with files and commit trailers."""
    rows = []
    for repo in REPOS:
        page = 1
        while True:
            got = gh(f'repos/{repo}/pulls?state=all&sort=updated&direction=desc&per_page=100&page={page}')
            for r in got:
                created, merged = parse_at(r['created_at']), parse_at(r.get('merged_at'))
                if created >= since or (merged and merged >= since):
                    rows.append((repo, r))
            if len(got) < 100 or parse_at(got[-1]['updated_at']) < since:
                break
            page += 1

    def detail(item):
        repo, r = item
        n = r['number']
        files = [f['filename'] for f in paged(f'repos/{repo}/pulls/{n}/files')]
        commits = paged(f'repos/{repo}/pulls/{n}/commits')
        sessions = sorted({s for c in commits for s in SESSION_RE.findall(c['commit']['message'])}
                          | set(SESSION_RE.findall(r.get('body') or '')))
        return {'repo': repo, 'number': n, 'title': r['title'], 'url': r['html_url'],
                'created_at': r['created_at'], 'merged_at': r.get('merged_at'),
                'draft': r.get('draft', False), 'files': files, 'sessions': sessions,
                **({'files_cut': True} if len(files) >= FILES_LISTED else {})}

    with ThreadPoolExecutor(max_workers=8) as pool:
        return list(pool.map(detail, rows))


def front(text):
    m = re.match(r'---\n(.*?)\n---\n', text, re.S)
    meta = {}
    if m:
        for line in m[1].splitlines():
            if ':' in line:
                k, v = line.split(':', 1)
                meta[k.strip()] = re.sub(r'^(["\'])(.*)\1$', r'\2', v.strip())
    return meta


def log_lines(text):
    """Dated bullets under a "## Progress log" (or any "Log") heading: (day, text)."""
    out, on = [], False
    for line in text.splitlines():
        if line.startswith('## '):
            on = re.search(r'\blog\b', line, re.I)
            continue
        m = on and re.match(r'- (?:\*\*)?(\d{4}-\d{2}-\d{2})(?::?\*\*)?:?\s*(.*)', line)
        if m:
            out.append((m[1], m[2]))
    return out


def short_text(s, n=220):
    s = re.sub(r'\s+', ' ', re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', s)).strip()
    return s if len(s) <= n else s[:n - 1].rstrip() + '…'


def private_url(path):
    return f'https://github.com/{PRIVATE}/blob/main/{path}'


_JOINS = {}


def gather(w, hub, private, prs):
    if (hub, private) not in _JOINS:
        programs = load_programs(hub, private)
        _JOINS[(hub, private)] = (programs, *load_sessions(private, programs))
    programs, by_session, short_to_session = _JOINS[(hub, private)]
    at = Attributor(programs, by_session, short_to_session)
    items, unread = [], {'inquiries': 0, 'user calls': 0, 'notes': 0}

    def add(kind, when, title, url, hits, repo, **extra):
        items.append({'kind': kind, 'at': when, 'repo': repo, 'title': title, 'url': url,
                      'programs': sorted(hits), 'why': hits, **extra})

    for pr in prs:
        hits = merge(at.paths(pr['files'], pr['repo']), at.sessions(pr['sessions']))
        ref = f"{pr['repo'].split('/')[1]}#{pr['number']}"
        cut = {'text': f'GitHub lists only its first {FILES_LISTED} files.'} if pr.get('files_cut') else {}
        if within(w, pr.get('merged_at')):
            add('pr-merged', pr['merged_at'], pr['title'], pr['url'], hits, pr['repo'], ref=ref, **cut)
        if within(w, pr['created_at']):
            add('pr-opened', pr['created_at'], pr['title'], pr['url'], hits, pr['repo'], ref=ref,
                draft=pr.get('draft', False), **cut)

    # Inquiries moved from tracker/inquiries/ to inquiries/ on 2026-12-09; the
    # older folder is read only where the store has no inquiries/ yet.
    inq = 'inquiries' if os.path.isdir(os.path.join(private, 'inquiries')) else os.path.join('tracker', 'inquiries')
    for folder, noun in ((os.path.join('tracker', 'tasks'), 'task'), (inq, 'inquiry')):
        files = glob.glob(os.path.join(private, folder, '*.*'))
        for f in inquiry_text.chosen(files) if noun == 'inquiry' else sorted(f for f in files if f.endswith('.md')):
            try:
                text = inquiry_text.as_markdown(open(f).read())
            except (KeyError, TypeError, ValueError):
                unread['inquiries'] += 1
                continue
            meta, rel = front(text), os.path.relpath(f, private)
            title = meta.get('title') or os.path.basename(f)
            hits = merge(at.key(meta.get('program', ''), 'program key'),
                         at.sessions([s for s in (meta.get('lead'), meta.get('session'), meta.get('origin')) if s]))
            for edge in ('opened', 'closed'):
                if in_days(w, meta.get(edge, '')):
                    add(f'{noun}-{edge}', meta[edge], title, private_url(rel), hits, 'mehrlander/web-tools-private')
            for day, line in log_lines(text):
                if in_days(w, day):
                    line_hits = merge(hits, at.sessions(SESSION_RE.findall(line)))
                    add(f'{noun}-log', day, title, private_url(rel), line_hits, 'mehrlander/web-tools-private',
                        text=short_text(line))

    # Open calls sit in user-calls/; closing a call moves it to user-calls/closed/.
    for f in sorted(glob.glob(os.path.join(private, 'user-calls', '*.json'))
                    + glob.glob(os.path.join(private, 'user-calls', 'closed', '*.json'))):
        try:
            c = json.load(open(f))
        except ValueError:
            unread['user calls'] += 1
            continue
        path = str(c.get('file') or '').split(':', 1)
        repo = path[0].split('@')[0] if len(path) == 2 else ''
        hits = merge(at.paths([path[1]], repo) if len(path) == 2 else {}, at.sessions([c.get('session', '')]))
        url = f"https://mehrlander.github.io/web-tools/pages/user-call.html#src={os.path.relpath(f, private)}"
        if within(w, c.get('created')):
            add('call-filed', c['created'], c.get('question') or c['id'], url, hits,
                'mehrlander/web-tools-private', call=c['id'], call_kind=c.get('kind'))
        closed = c.get('closed') if isinstance(c.get('closed'), dict) else {}
        if closed and within(w, closed.get('at')):
            add('call-answered', closed['at'], c.get('question') or c['id'], url, hits,
                'mehrlander/web-tools-private', call=c['id'], call_kind=c.get('kind'),
                answer=short_text(str(closed.get('answer') or ''), 80))

    notes = os.path.join(private, 'notes', 'notes.jsonl')
    charters = {f"{p['repo']}:{p['charter']}": p['name'] for p in programs if p['charter']}
    # A charter's earlier addresses (watches.charters): a former folder, or the
    # repository its declaration moved from, which no watched path covers.
    earlier = {a: p['name'] for p in programs for a in p['charters'] if a not in charters}
    for line in open(notes) if os.path.exists(notes) else []:
        try:
            n = json.loads(line)
        except ValueError:
            unread['notes'] += 1
            continue
        if not within(w, n.get('at')):
            continue
        about = str(n.get('about') or '')
        repo, _, path = about.partition(':')
        m = re.match(r'claude/([a-z0-9-]+)-standing$', str(n.get('author') or ''))
        base = about.split('#')[0]
        hits = merge(at.paths([path], repo) if path else {}, at.key(m[1], 'author') if m else {},
                     at.key(earlier.get(base, ''), f'charter {base}'),
                     at.sessions(SESSION_RE.findall(str(n.get('author') or ''))))
        kind = 'charter-note' if about in charters or about in earlier else 'note'
        add(kind, n['at'], about or '(no subject)', private_url('notes/notes.jsonl'), hits,
            'mehrlander/web-tools-private', author=n.get('author'), text=short_text(str(n.get('text') or '')), note=n.get('id'))

    items.sort(key=lambda i: (parse_at(i['at']) or w['start']))
    return programs, items, {k: v for k, v in unread.items() if v}


# ── Output ───────────────────────────────────────────────────────────────────

def digest(w, hub, private, prs, program=None, pr_source='github'):
    programs, items, unread = gather(w, hub, private, prs)
    if program:
        items = [i for i in items if program in i['programs']]
    counts = {}
    for i in items:
        for p in i['programs'] or ['(unattributed)']:
            counts.setdefault(p, {}).setdefault(i['kind'], 0)
            counts[p][i['kind']] += 1
    return {
        'schema': 'progress-digest/1',
        'window': {k: (v.isoformat() if isinstance(v, dt.datetime) else v) for k, v in w.items()},
        'tz': str(TZ),
        'generated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'program': program,
        'pull_requests': pr_source,
        **({'unread': unread} if unread else {}),
        'programs': [{'name': p['name'], 'label': p['label'], 'emoji': p['emoji']} for p in programs],
        'counts': counts,
        'items': items,
    }


def md_line(i):
    when = parse_at(i['at']).astimezone(TZ)
    stamp = when.strftime('%m/%d %H:%M') if 'T' in str(i['at']) else when.strftime('%m/%d')
    head = f"[{i['ref']}]({i['url']}) {i['title']}" if i.get('ref') else f"[{i['title']}]({i['url']})"
    if i['kind'] == 'call-answered' and i.get('answer'):
        head += f": *{i['answer']}*"
    if i.get('text'):
        head += f": {i['text']}"
    if i['kind'] in ('note', 'charter-note'):
        head = f"`{i['title']}` ({i.get('author')}): {i.get('text', '')}"
    return f'- `{stamp}` {head}'


def to_markdown(d):
    w = d['window']
    span = w['first'] if w['kind'] == 'day' else f"{w['first']} to {w['last']}"
    title = f"Progress, {'day' if w['kind'] == 'day' else 'week'} {w['label']}"
    if d['program']:
        title += f", program {d['program']}"
    out = [f'# {title}', '',
           f"{span}, {d['tz']}. Generated {d['generated']} by `python/progress-digest.py` in web-tools."]
    if d['pull_requests'] != 'github':
        out.append(f"Pull requests: {d['pull_requests']}.")
    if d.get('unread'):
        out.append('Not read, since the JSON does not parse: ' + ', '.join(f'{n} of the {k}' for k, n in d['unread'].items()) + '.')
    out += ['']
    kinds = [k for k, _ in KINDS if any(k in c for c in d['counts'].values())]
    order = [p['name'] for p in d['programs'] if p['name'] in d['counts']] + \
            (['(unattributed)'] if '(unattributed)' in d['counts'] else [])
    if not order:
        return '\n'.join(out + ['Nothing moved in this window.', ''])
    short = {'pr-merged': 'PRs merged', 'pr-opened': 'PRs opened', 'task-opened': 'tasks opened',
             'task-closed': 'tasks closed', 'inquiry-opened': 'inquiries opened', 'inquiry-closed': 'inquiries closed',
             'inquiry-log': 'inquiry log', 'task-log': 'task log', 'call-filed': 'calls filed',
             'call-answered': 'calls answered', 'charter-note': 'charter notes', 'note': 'notes'}
    out += ['| Program | ' + ' | '.join(short[k] for k in kinds) + ' |',
            '|---|' + '---:|' * len(kinds)]
    for p in order:
        out.append(f'| {p} | ' + ' | '.join(str(d['counts'][p].get(k, '')) for k in kinds) + ' |')
    out.append('')
    mark = {p['name']: p['emoji'] or p['name'] for p in d['programs']}
    out += ['Marks: ' + ', '.join(f"{p['emoji']} {p['label']}" for p in d['programs'] if p['name'] in d['counts'])
            + '. An item without a mark is unattributed.', '']
    for k, _ in KINDS:
        group = [i for i in d['items'] if i['kind'] == k]
        if group:
            out += [f'## {KIND_LABEL[k]} ({len(group)})', '']
            out += [md_line(i) + (' ' + ''.join(mark.get(p, p) for p in i['programs']) if i['programs'] else '')
                    for i in group] + ['']
    return '\n'.join(out).rstrip() + '\n'


def write(d, private):
    w = d['window']
    folder = os.path.join(private, 'progress', 'daily' if w['kind'] == 'day' else 'weekly')
    os.makedirs(folder, exist_ok=True)
    base = os.path.join(folder, w['label'])
    with open(base + '.json', 'w') as f:
        json.dump(d, f, indent=1, ensure_ascii=False)
        f.write('\n')
    with open(base + '.md', 'w') as f:
        f.write(to_markdown(d))
    return base


def write_index(private):
    root = os.path.join(private, 'progress')
    idx = {'schema': 'progress-index/1', 'daily': [], 'weekly': []}
    for kind in ('daily', 'weekly'):
        for f in sorted(glob.glob(os.path.join(root, kind, '*.json')), reverse=True):
            try:
                d = json.load(open(f))
            except ValueError:
                print(f'progress-digest: {kind}/{os.path.basename(f)} does not parse, so the index leaves it out', file=sys.stderr)
                continue
            idx[kind].append({'label': d['window']['label'], 'path': os.path.relpath(f, private).replace(os.sep, '/'),
                              'generated': d.get('generated'),
                              'counts': {p: sum(c.values()) for p, c in d.get('counts', {}).items()}})
    # A day whose run failed is never written later, so each run names the gaps.
    days = sorted(x['label'] for x in idx['daily'])
    if days:
        first, last = dt.date.fromisoformat(days[0]), dt.date.fromisoformat(days[-1])
        every = ((first + dt.timedelta(days=k)).isoformat() for k in range((last - first).days))
        gone = [x for x in every if x not in days]
        if gone:
            print(f'progress-digest: no digest for {", ".join(gone)}; --day writes one', file=sys.stderr)
    with open(os.path.join(root, 'index.json'), 'w') as f:
        json.dump(idx, f, indent=1)
        f.write('\n')


def main(argv=None):
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--day', help='YYYY-MM-DD, a day in the owner\'s time zone')
    g.add_argument('--week', help='YYYY-Www, an ISO week')
    g.add_argument('--backfill', type=int, metavar='N', help='the last N days before today, and the weeks they fall in')
    ap.add_argument('--program', help='only items attributed to this program')
    ap.add_argument('--hub', default=here, help='web-tools checkout (default: this one)')
    ap.add_argument('--private', default=os.path.join(os.path.dirname(here), 'web-tools-private'),
                    help='web-tools-private checkout (default: beside this one)')
    ap.add_argument('--json', action='store_true', help='print JSON rather than Markdown')
    ap.add_argument('--write', action='store_true', help='write into <private>/progress/ and refresh its index')
    ap.add_argument('--offline', action='store_true', help='skip GitHub: no pull requests')
    ap.add_argument('--prs', help='read pull requests from this JSON file rather than GitHub')
    ap.add_argument('--save-prs', metavar='FILE', help='also save the pull requests read from GitHub to FILE')
    a = ap.parse_args(argv)
    if a.write and a.program:
        ap.error('--write covers every program; drop --program')

    if a.backfill is not None and a.backfill < 1:
        ap.error('--backfill takes a number of days, 1 or more')
    if a.backfill:
        today = dt.datetime.now(TZ).date()
        days = [(today - dt.timedelta(days=k)).isoformat() for k in range(a.backfill, 0, -1)]
        windows = [day_window(x) for x in days] + [week_window(x) for x in sorted({week_of(x) for x in days})]
    else:
        windows = [day_window(a.day) if a.day else week_window(a.week)]

    since = min(x['start'] for x in windows)
    if a.prs:
        prs, source = json.load(open(a.prs)), f'from {os.path.basename(a.prs)}'
    elif a.offline:
        prs, source = [], 'not read (--offline)'
    else:
        prs, source = fetch_prs(since), 'github'
        if a.save_prs:
            with open(a.save_prs, 'w') as f:
                json.dump(prs, f, indent=1)

    for w in windows:
        d = digest(w, a.hub, a.private, prs, a.program, source)
        if a.write:
            print(write(d, a.private), file=sys.stderr)
        elif a.json:
            print(json.dumps(d, indent=1, ensure_ascii=False))
        else:
            print(to_markdown(d))
    if a.write:
        write_index(a.private)


if __name__ == '__main__':
    try:
        main()
    except RuntimeError as e:
        sys.exit(f'progress-digest: {e}')
