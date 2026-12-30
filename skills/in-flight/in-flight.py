#!/usr/bin/env python3
# in-flight.py: what work is live right now, and does any of it touch mine?
#
# Answers the pre-work question "is something already going on here?" before a
# session starts editing. It reports three things per repo:
#
#   1. Claims      tracker tasks marked in-progress, each with its owning branch
#   2. Live        branches carrying commits that are not on the base branch
#   3. Stale       claims whose branch has already landed, vanished, or gone quiet
#
# The load-bearing measurement is the ahead-count. A branch with zero commits
# not reachable from the base branch cannot be in flight, whatever its name or
# age says, and in a merge-commit repo that retires the overwhelming majority of
# a stale branch estate in one pass. Where a repo squash-merges, the ahead-count
# stays positive after landing, so every live candidate also gets a content
# check: how many of the paths it touched still differ from base. Both signals
# are reported; neither is silently blended into a verdict.
#
# Claims are the trust problem this exists to fix. A tracker task says
# "in-progress" until someone edits it, so a claim outlives the work by default
# and the board quietly starts lying. Reconciling every claim against its branch
# is what keeps the claim layer worth reading.
#
# Portable: python3, stdlib only, no network. What it tells a session to do is in
# in-flight-strings.csv beside it, read through ../hooks/strings_file.py.
# Canonical source: mehrlander/web-tools at skills/in-flight/in-flight.py
# (ships inside the `portable` plugin, beside the `in-flight` skill that drives it)
#
# Usage:
#   python3 skills/in-flight/in-flight.py [REPO ...] [options]
#
#   REPO ...          repo paths to scan (default: the current directory)
#   --paths P [P ...] report which live branches touch these files or folders
#   --prs FILE        overlay open PRs from a JSON array of objects carrying
#                     number, title, head (branch name), draft, url; lets a
#                     session pass MCP- or API-fetched PRs in without this
#                     script needing network or a token
#   --base REF        base branch (default: origin's HEAD, else origin/main)
#   --quiet-days N    a live branch idle this long is reported quiet (default 7)
#   --fetch           run `git fetch origin --prune` first (the only write)
#   --all-claims      list healthy claims individually, not just as a count
#   --worktree        read tracker tasks from the checked-out files rather than
#                     the base branch (the default; tracker state lives on base)
#   --json            emit the finding as JSON instead of markdown
#
# Exit status is 0 whatever it finds; this is a report, not a gate. What it could
# not read (a fetch that failed, branches the clone does not hold) is said in the
# report, and 2 is for a run that scanned no repo, as with a base nobody has.

import argparse
import json
import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'hooks'))
try:
    from strings_file import beside  # noqa: E402
except ImportError:
    # Fetched alone, by a session without the plugin.
    def beside(_):
        return lambda key, /, **_: f'{key}: its words are in in-flight-strings.csv, beside this script in mehrlander/web-tools.'

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'inquiries'))
try:
    import inquiry_text  # noqa: E402  (skills/inquiries/inquiry_text.py, a record's Markdown or JSON)
except ImportError:
    # Fetched alone: a Markdown record is still read, and a JSON one is reported as unread.
    class inquiry_text:
        chosen = staticmethod(sorted)

        @staticmethod
        def as_markdown(text):
            if text.lstrip().startswith('{'):
                raise ValueError('a JSON record needs inquiry_text.py, in mehrlander/web-tools skills/inquiries/')
            return text

wording = beside(__file__)

CLAIM_STATUS = 'in-progress'
# A claim's mark in the report: a tracker task's ticket, an inquiry's compass.
MARK = {'task': '🎫', 'inquiry': '🧭'}


# ── git ─────────────────────────────────────────────────────────────────────

class Unread(Exception):
    """A git command whose answer the report rests on failed; why, in git's words."""


def must(repo, *args, timeout=120):
    """Run a git command, returning stdout, and raise Unread where it fails."""
    try:
        r = subprocess.run(['git', '-C', repo, *args],
                           capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise Unread(f'git {args[0]} took more than {timeout} seconds')
    except OSError as e:
        raise Unread(str(e))
    if r.returncode:
        raise Unread((r.stderr.strip().splitlines() or [f'git {args[0]} failed'])[-1])
    return r.stdout


def git(repo, *args):
    """Run a git command, returning stdout. Failure yields '' rather than raising,
    for the calls that treat absence as a legitimate answer; must() is the other."""
    try:
        r = subprocess.run(['git', '-C', repo, *args],
                           capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.SubprocessError):
        return ''
    return r.stdout if r.returncode == 0 else ''


def git_ok(repo, *args):
    """True when the command succeeds. For existence probes."""
    try:
        r = subprocess.run(['git', '-C', repo, *args],
                           capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.SubprocessError):
        return False
    return r.returncode == 0


def is_repo(path):
    return git(path, 'rev-parse', '--git-dir').strip() != ''


def is_shallow(repo):
    """Whether the checkout omits history rather than carrying all of it.

    This decides whether a failed `merge-base` may be read as evidence. In a
    shallow clone the common ancestor is simply absent from the object store,
    so an old branch and today's base report no merge-base while sharing a
    perfectly ordinary history. Measured here on 2026-09-10: a web-session
    clone reached back only to 2026-08-18, and five open pull requests read as
    orphaned; `git fetch --unshallow` gave every one of them a merge-base in 24
    seconds. Classifying on the unguarded answer nearly closed them."""
    return git(repo, 'rev-parse', '--is-shallow-repository').strip() == 'true'


def default_base(repo):
    """origin's own idea of its default branch, else main, else master."""
    head = git(repo, 'symbolic-ref', 'refs/remotes/origin/HEAD').strip()
    if head.startswith('refs/remotes/'):
        return head[len('refs/remotes/'):]
    for cand in ('origin/main', 'origin/master'):
        if git_ok(repo, 'rev-parse', '--verify', '--quiet', cand):
            return cand
    return 'origin/main'


def repo_slug(repo):
    """owner/repo parsed from the origin URL, for links. None when unparseable.

    Not anchored on github.com: a Claude Code web sandbox rewrites origin to a
    local git proxy (`http://local_proxy@127.0.0.1:PORT/git/owner/repo`), so
    insisting on the public host loses the slug in exactly the environment this
    runs in most. The last two path segments are the slug under every form."""
    url = git(repo, 'remote', 'get-url', 'origin').strip()
    if not url:
        return None
    url = re.sub(r'\.git$', '', url)
    url = re.sub(r'^[a-z+]+://[^/]*/', '', url)          # scheme, creds, host
    url = re.sub(r'^[^@]+@[^:]+:', '', url)              # scp-style git@host:
    segs = [s for s in url.split('/') if s and s != 'git']
    return '/'.join(segs[-2:]) if len(segs) >= 2 else None


def fetch_age(repo):
    """Seconds since the last fetch, or None when never fetched. A scan of
    stale refs is a reading of the past, so the age is part of the finding."""
    gitdir = git(repo, 'rev-parse', '--git-dir').strip()
    if not gitdir:
        return None
    if not os.path.isabs(gitdir):
        gitdir = os.path.join(repo, gitdir)
    fh = os.path.join(gitdir, 'FETCH_HEAD')
    try:
        # A fetch that failed leaves the file empty, with the time it failed.
        return time.time() - os.path.getmtime(fh) if os.path.getsize(fh) else None
    except OSError:
        return None


def fetched_only(repo):
    """The branches this clone fetches where it does not fetch every one, else
    []: in a clone of main alone, no other branch is there to be found."""
    specs = git(repo, 'config', '--get-all', 'remote.origin.fetch').split()
    names = [s.lstrip('+').split(':')[0].removeprefix('refs/heads/') for s in specs]
    return [] if '*' in names else names


# ── branch classification ───────────────────────────────────────────────────

def classify_branches(repo, base, shallow=False):
    """Every remote branch, sorted into landed / unrelated / unknown / live.

    landed     no commits outside base: cannot be in flight
    unrelated  no merge-base with base, on a COMPLETE clone: a rewritten or
               foreign history line, structurally unable to be current work
    unknown    no merge-base with base, on a SHALLOW clone: undecidable here,
               because the ancestor may simply be one of the omitted commits
    live       carries commits not reachable from base: the candidate set

    The unrelated/unknown split is the whole reason `shallow` is a parameter.
    A missing merge-base has two causes that look identical, and only one of
    them is a fact about the branch; see is_shallow() for the measurement that
    forced the distinction. Reporting the ambiguous case as `unrelated` states
    a conclusion the object store cannot support.

    One for-each-ref gives every branch's commits ahead of and behind the base.
    A branch behind by every commit the base has shares none with it, which is
    the case of no merge-base. Git before 2.41 has no such field, so there each
    branch is asked by itself, for the same two numbers.
    """
    fields = '%(committerdate:unix)%09%(committerdate:short)%09%(refname:short)%09%(symref)%09'
    refs = lambda own: must(repo, 'for-each-ref', 'refs/remotes/origin', '--format', fields + own + '%09%(subject)')
    try:
        out = refs(f'%(ahead-behind:{base})')
    except Unread:
        out = refs('')
    base_short = base.split('/', 1)[-1]
    total = int(must(repo, 'rev-list', '--count', base))
    now = time.time()
    landed, unrelated, unknown, live = [], [], [], []
    rest = []

    for line in out.splitlines():
        unix, iso, ref, symref, own, subject = line.split('\t', 5)
        name = ref[len('origin/'):] if ref.startswith('origin/') else ref
        # origin/HEAD is an alias of another branch. Its short name is `origin`,
        # so it is told by where it points.
        if symref or name == base_short or ref == base:
            continue
        try:
            days = int((now - int(unix)) // 86400)
        except ValueError:
            days = None

        rest.append(({'branch': name, 'days': days, 'subject': subject, 'last': iso}, own))

    apart = lambda r: ' '.join(must(repo, 'rev-list', '--left-right', '--count',
                                    f"origin/{r[0]['branch']}...{base}").split())
    with ThreadPoolExecutor(max_workers=8) as pool:
        counts = [own for _, own in rest] if all(own for _, own in rest) else list(pool.map(apart, rest))
    for (rec, _), own in zip(rest, counts):
        ahead, behind = map(int, own.split())
        if ahead and behind == total:
            (unknown if shallow else unrelated).append(rec)
            continue
        rec['ahead'] = ahead
        (live if ahead else landed).append(rec)

    live.sort(key=lambda r: (r['days'] is None, r['days']))
    return {'live': live, 'landed': landed, 'unrelated': unrelated,
            'unknown': unknown}


def content_signal(repo, base, branch):
    """For one live branch: paths it touched, and which of those still differ
    from base. Zero unlanded paths on a branch that is ahead means the content
    reached base by another route (a squash), so the ahead-count alone would
    overstate it. Only ever run over the live set, which is small."""
    ref = f'origin/{branch}'
    touched = {p for p in must(repo, 'log', '--no-merges', '--format=',
                              '--name-only', '-z', ref, '--not', base).split('\0') if p}
    if not touched:
        return {'touched': [], 'unlanded': []}
    differ = {p for p in must(repo, 'diff', '--name-only', '-z', base, ref).split('\0') if p}
    return {'touched': sorted(touched), 'unlanded': sorted(touched & differ)}


SESSION_RE = re.compile(r'https://claude\.ai/code/session_[A-Za-z0-9]+')


def sessions_for(repo, base, branch):
    """The Claude Code session(s) that authored a branch, read from the
    `Claude-Session:` commit trailer.

    That trailer is the only session identity git carries. The commits are
    SSH-signed, but the signing key is Anthropic's and constant: measured across
    41 distinct sessions in one repo it never varied, so the signature
    authenticates the author, not the session. Nothing else in the object,
    author, or committer names a session either.

    The branch's own commits are read first, since that set is exactly its work:
    a count drawn from them is a true "worked across N sessions". Reading a
    window back from the tip instead would run past the branch point into the
    base branch's history and inflate the count with sessions that never touched
    this branch. Merge commits are skipped throughout: GitHub generates them and
    they carry no trailer.

    A merged branch has no own commits, so it falls back to a short window at
    the tip, which still names the session that wrote it. That fallback can
    reach past the branch point, so it yields one session rather than a count.

    Returns the most recent session first.
    """
    def scan(text):
        ordered, seen = [], set()
        for m in SESSION_RE.finditer(text):
            if m.group(0) not in seen:
                seen.add(m.group(0))
                ordered.append(m.group(0))
        return ordered

    own = scan(git(repo, 'log', '--no-merges', '-40', '--format=%B',
                   f'origin/{branch}', '--not', base))
    if own:
        return own
    return scan(git(repo, 'log', '--no-merges', '-3', '--format=%B',
                    f'origin/{branch}'))[:1]


def touches(paths, targets):
    """Which target paths a branch's touched set hits. A target naming a folder
    matches everything beneath it."""
    hits = set()
    for t in targets:
        t = t.rstrip('/')
        for p in paths:
            if p == t or p.startswith(t + '/'):
                hits.add(t)
                break
    return sorted(hits)


# ── tracker claims ──────────────────────────────────────────────────────────

SKIP_DIRS = {'.git', 'node_modules', 'dist', '.venv', '__pycache__', 'archive'}


def find_task_dirs(repo):
    """Every tracker/tasks directory in the repo, and the inquiry folder at its
    root (inquiries/, or tracker/inquiries/ before the 2026-12-09 move). A repo
    may hold several trackers, one per workspace."""
    found = []
    for root, dirs, _files in os.walk(repo):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        if os.path.basename(root) == 'tasks' and os.path.basename(os.path.dirname(root)) == 'tracker':
            found.append(root)
    for rel in ('inquiries', os.path.join('tracker', 'inquiries')):
        if os.path.isdir(os.path.join(repo, rel)):
            found.append(os.path.join(repo, rel))
    return sorted(found)


def parse_frontmatter(text):
    """The tracker record parser contract: a leading --- block of flat key: value
    scalars, split on the first colon. Malformed input degrades to fewer keys,
    never to an exception, because task files arrive from channels that never
    ran a YAML validator."""
    if not text.startswith('---'):
        return {}
    lines = text.split('\n')
    if not lines or lines[0].strip() != '---':
        return {}
    fm = {}
    for line in lines[1:]:
        if line.strip() == '---':
            break
        if ':' not in line or line.lstrip().startswith('#'):
            continue
        k, v = line.split(':', 1)
        k = k.strip()
        v = v.split('#')[0].strip() if k == 'status' else v.strip()
        if k:
            fm[k] = v
    return fm


TASK_PATH_RE = re.compile(r'(?:^|/)tracker/tasks/[^/]+\.md$')
# An inquiry record sits at the repo's root folder, never under skills/.
INQUIRY_PATH_RE = re.compile(r'^(?:tracker/)?inquiries/[^/]+\.(?:md|json)$')


def base_task_files(repo, base):
    """Task and inquiry record paths as the BASE branch has them.

    Tracker state lives on the base branch by design: that is
    what makes it the one place every session checks. Reading the working tree
    instead reads whatever the checked-out branch happens to carry, which is
    stale the moment another session commits a task to base, and which reports a
    task closed on base as still in progress. This was measured on this repo:
    three tasks closed on main went on reading as in-progress from a feature
    branch until the source moved here.
    """
    out = git(repo, 'ls-tree', '-r', '-z', '--name-only', base)
    return record_files(p for p in out.split('\0') if p)


def record_files(paths):
    """The task files and inquiry records among `paths`, one path a record."""
    paths = list(paths)
    return sorted([*(p for p in paths if TASK_PATH_RE.search(p)),
                   *inquiry_text.chosen(p for p in paths if INQUIRY_PATH_RE.match(p))])


def sibling_private_repo(repo):
    """Sibling web-tools-private checkout when scanning web-tools after tracker/ moved."""
    slug = repo_slug(repo)
    name = os.path.basename(os.path.abspath(repo))
    if slug != 'mehrlander/web-tools' and not (name == 'web-tools' or (name.startswith('web-tools-') and not name.startswith('web-tools-private'))):
        return None
    parent = os.path.dirname(os.path.abspath(repo))
    for cand in (
        os.path.join(parent, 'web-tools-private', 'main'),
        os.path.join(parent, 'web-tools-private-main'),
        os.path.join(parent, 'web-tools-private'),
    ):
        if is_repo(cand):
            return cand
    return None


def local_files(repo, dirs):
    """record_files() over the working tree's task and inquiry folders."""
    return record_files(os.path.relpath(os.path.join(d, fn), repo).replace(os.sep, '/') for d in dirs for fn in os.listdir(d))


def read_claims(repo, base, worktree=False):
    """Tasks marked in-progress, across every tracker in the repo, and open
    inquiry records that name a branch: (front matter `branch:`). Tracker
    tasks were retired on 2026-12-09; their in-progress claims are still read
    so a stale one shows, and inquiries carry new claims.

    Reads the base branch unless `worktree` is set or the base carries no
    tracker at all (an unadopted repo, or a task dir that only exists on this
    branch), in which case the checked-out files are the only source there is.
    For web-tools after tracker/ moved to web-tools-private, falls back to a
    sibling web-tools-private checkout when present.
    """
    claims, total = [], 0
    task_repo, task_base = repo, base
    source = 'base'
    files = [] if worktree else base_task_files(task_repo, task_base)
    if not files:
        local_dirs = find_task_dirs(task_repo)
        if local_dirs:
            source = 'worktree'
            files = local_files(task_repo, local_dirs)
        else:
            priv = sibling_private_repo(repo)
            if priv:
                task_repo = priv
                task_base = default_base(priv)
                files = [] if worktree else base_task_files(task_repo, task_base)
                if not files:
                    source = 'worktree'
                    files = local_files(task_repo, find_task_dirs(task_repo))

    for path in files:
        if source == 'base':
            text = git(task_repo, 'show', f'{task_base}:{path}')
        else:
            try:
                with open(os.path.join(task_repo, path), encoding='utf-8', errors='replace') as fh:
                    text = fh.read()
            except OSError:
                continue
        if INQUIRY_PATH_RE.match(path):
            try:
                text = inquiry_text.as_markdown(text)
            except (KeyError, TypeError, ValueError) as e:
                print(f'in-flight: {path} is left out, as it could not be read: {e}', file=sys.stderr)
                continue
        fm = parse_frontmatter(text[:8192])
        total += 1
        title = fm.get('title') or os.path.splitext(os.path.basename(path))[0]
        if INQUIRY_PATH_RE.match(path):
            if fm.get('status') == 'open' and fm.get('branch'):
                claims.append({'title': title, 'session': fm['branch'], 'next': '',
                               'opened': fm.get('opened') or '', 'path': path, 'kind': 'inquiry'})
        elif fm.get('status') == CLAIM_STATUS:
            claims.append({
                'title': title,
                'session': fm.get('session') or '',
                'next': fm.get('next') or '',
                'opened': fm.get('opened') or '',
                'path': path,
                'kind': 'task',
            })
    return claims, total, source


# ── reconciliation ──────────────────────────────────────────────────────────

def reconcile(claims, index, quiet_days):
    """Judge each claim against the branch it names. This is the whole point:
    a claim is a statement about the world that decays silently, so it is worth
    only as much as the last time something checked it."""
    for c in claims:
        b = c['session']
        if not b:
            c['verdict'] = 'unverifiable'
            c['why'] = 'claim names no branch'
            continue
        b = b[len('origin/'):] if b.startswith('origin/') else b
        c['session'] = b
        rec = index.get(b)
        if rec is None and c.get('kind') == 'inquiry':
            # An inquiry in web-tools-private often names a branch of another
            # repository, so a branch missing here proves nothing.
            c['verdict'] = 'unverifiable'
            c['why'] = 'no such branch in this repo; the record may name another repo\'s branch'
        elif rec is None:
            c['verdict'] = 'stale'
            c['why'] = 'branch no longer exists'
        elif rec['state'] == 'landed':
            c['verdict'] = 'stale'
            c['why'] = wording('claim_landed', kind=c.get('kind', 'task'))
        elif rec['state'] == 'unrelated':
            c['verdict'] = 'stale'
            c['why'] = 'branch shares no history with the base branch'
        elif rec['state'] == 'unknown':
            # Not stale: undecidable. A shallow clone cannot tell a genuinely
            # unrelated branch from one whose ancestor was simply not fetched,
            # and a claim must not be retired on an answer the clone cannot give.
            c['verdict'] = 'unverifiable'
            c['why'] = wording('claim_unplaced')
        elif rec.get('unlanded') == 0:
            c['verdict'] = 'stale'
            c['why'] = f"ahead {rec['ahead']} but no path differs from base; content landed"
        elif rec['days'] is not None and rec['days'] > quiet_days:
            c['verdict'] = 'quiet'
            c['why'] = f"live, last commit {rec['days']}d ago"
        else:
            c['verdict'] = 'live'
            c['why'] = f"live, last commit {rec['last']}"
    return claims


def scan(repo, args, all_prs):
    base = args.base or default_base(repo)
    if not git_ok(repo, 'rev-parse', '--verify', '--quiet', base + '^{commit}'):
        raise Unread(f'no such base branch {base}')
    slug = repo_slug(repo)
    shallow = is_shallow(repo)
    prs_by_head = prs_for(all_prs, slug)
    groups = classify_branches(repo, base, shallow)

    def look(rec):
        rec['sessions'] = sessions_for(repo, base, rec['branch'])
        rec['hits'] = []
        try:
            sig = content_signal(repo, base, rec['branch'])
        except Unread as e:
            rec.update(touched=None, unlanded=None, unlanded_paths=[], unread=str(e))
            return
        rec.update(touched=len(sig['touched']), unlanded=len(sig['unlanded']), unlanded_paths=sig['unlanded'][:12])
        # A file whose change is on base already is no longer worked on there.
        rec['hits'] = touches(sig['unlanded'], args.paths)
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(look, groups['live']))

    index = {}
    for state in ('live', 'landed', 'unrelated', 'unknown'):
        for rec in groups[state]:
            index[rec['branch']] = {**rec, 'state': state}

    claims, total_tasks, claims_source = read_claims(repo, base, args.worktree)
    reconcile(claims, index, args.quiet_days)

    for rec in groups['live']:
        pr = prs_by_head.get(rec['branch'])
        rec['pr'] = pr
        # The commit trailer is preferred: it is attached to the work and
        # survives the PR being merged or closed. The PR body is the fallback.
        rec['session_from'] = 'commit' if rec['sessions'] else ''
        if not rec['sessions'] and pr and pr.get('session'):
            rec['sessions'] = [pr['session']]
            rec['session_from'] = 'pr'
        rec['claim'] = next((c['title'] for c in claims
                             if c['session'] == rec['branch']), None)

    # An open PR whose branch is not live has nothing left to deliver: it was
    # merged by another route, or its branch was rewritten out from under it.
    # The `unknown` case is the exception and is stated as a question rather
    # than a finding: on a shallow clone the branch may be ordinary work whose
    # merge-base was never fetched, which is exactly the reading that would
    # retire a live pull request.
    orphan_prs = [
        {**pr, 'why': ('branch gone' if pr['head'] not in index
                       else wording('pull_unplaced') if index[pr['head']]['state'] == 'unknown'
                       else 'branch ' + index[pr['head']]['state']),
         'undecided': index.get(pr['head'], {}).get('state') == 'unknown'}
        for head, pr in prs_by_head.items()
        if index.get(head, {}).get('state') != 'live'
    ]

    return {
        'repo': os.path.abspath(repo),
        'slug': slug,
        'base': base,
        'shallow': shallow,
        'fetched_only': fetched_only(repo),
        'fetch_age': fetch_age(repo),
        'counts': {k: len(v) for k, v in groups.items()},
        'unplaced': {'count': len(groups['unknown']), 'newest': max(x['last'] for x in groups['unknown'])} if groups['unknown'] else None,
        'total_branches': sum(len(v) for v in groups.values()),
        'total_tasks': total_tasks,
        'claims_source': claims_source,
        'live': groups['live'],
        'claims': claims,
        'orphan_prs': orphan_prs,
    }


# ── report ──────────────────────────────────────────────────────────────────

def blink(slug, branch):
    if not slug:
        return f'`{branch}`'
    return f'[{branch}](https://github.com/{slug}/tree/{branch})'


def plink(slug, pr):
    url = pr.get('url') or (f"https://github.com/{slug}/pull/{pr['number']}" if slug else '')
    label = f"#{pr['number']}" + (' (draft)' if pr.get('draft') else '')
    return f'[{label}]({url})' if url else label


def slink(sessions, origin):
    """The authoring session as a link. A second session on the same branch is
    reported by count rather than listed: the point is that the branch changed
    hands, and the most recent session is the one to open."""
    if not sessions:
        return '**none**'
    label = 'session' + (f' +{len(sessions) - 1}' if len(sessions) > 1 else '')
    # A PR-sourced link describes the PR's author, which need not be the author
    # of the branch's latest commits. Mark it rather than implying equivalence.
    return f'[{label}]({sessions[0]})' + (' (via PR)' if origin == 'pr' else '')


def humanize(seconds):
    if seconds is None:
        return 'never fetched'
    if seconds < 3600:
        return f'{int(seconds // 60)}m ago'
    if seconds < 86400:
        return f'{int(seconds // 3600)}h ago'
    return f'{int(seconds // 86400)}d ago'


def fetched(r):
    return 'not fetched since it was cloned, or its last fetch failed' if r['fetch_age'] is None else f"fetched {humanize(r['fetch_age'])}"


def unlooked(results):
    """What the scan did not see, one line each: where there is any, that no
    live branch was found does not say that none is there."""
    out = []
    for r in results:
        name = r['slug'] or os.path.basename(r['repo'])
        if r['fetched_only']:
            out.append(f"{name}: this clone fetches only {', '.join(r['fetched_only'])}")
        if r.get('fetch_error'):
            out.append(f'{name}: the fetch failed, so a branch pushed since is not here')
        unread = [x['branch'] for x in r['live'] if x.get('unread')]
        if unread:
            out.append(f"{name}: git could not read what {', '.join(unread[:5])}{' and others' if len(unread) > 5 else ''} changed")
    return out


def render(results, args):
    out = [f'# In flight: {date.today().isoformat()}', '']
    out.append('> Generated by `in-flight.py` (read-only). '
               '**Live** means the branch carries commits the base branch does not. '
               'A branch that is not live cannot be in flight, whatever its name says.')
    out.append('')

    any_live = any(r['live'] for r in results)
    any_stale = any(c['verdict'] == 'stale' for r in results for c in r['claims'])

    for r in results:
        name = r['slug'] or os.path.basename(r['repo'])
        c = r['counts']
        out.append(f'## {name}')
        out.append('')
        tail = (f"{c['unrelated']} on an unrelated history line"
                if not r.get('shallow')
                else f"{c.get('unknown', 0)} undecidable")
        out.append(f"{r['total_branches']} branches: **{c['live']} live**, "
                   f"{c['landed']} fully merged, {tail}. "
                   f"Base `{r['base']}`, {fetched(r)}.")
        out.append('')
        if r.get('fetch_error'):
            out.append(f"⚠ **The fetch failed** ({r['fetch_error']}), so the branches are as they were {fetched(r)}.")
            out.append('')
        if r['fetched_only']:
            out.append(wording('clone_partial', branches=r['fetched_only']))
            out.append('')
        if r.get('shallow'):
            n = c.get('unknown', 0)
            out.append(wording('clone_shallow', branches=f"{n} branch{'' if n == 1 else 'es'}"))
            out.append('')

        # Claims first: the declared answer, and the one that decays.
        live_claims = [x for x in r['claims'] if x['verdict'] in ('live', 'quiet')]
        bad_claims = [x for x in r['claims'] if x['verdict'] not in ('live', 'quiet')]
        if not r['claims']:
            out.append(f"**Claimed:** nothing. 0 of {r['total_tasks']} tracker tasks and inquiry records "
                       f"on `{r['base']}` are marked `{CLAIM_STATUS}` or open on a branch"
                       + (', so the claim layer is unfed here and says nothing about '
                          'what is live.' if r['total_tasks'] else '.'))
            out.append('')
        else:
            src = 'the working tree' if r['claims_source'] == 'worktree' else f"`{r['base']}`"
            out.append(f"**Claimed:** {len(r['claims'])} of {r['total_tasks']} tasks and inquiries on {src} "
                       f"marked `{CLAIM_STATUS}` or open on a branch, {len(live_claims)} confirmed against "
                       f"a live branch.")
            out.append('')
            if live_claims or args.all_claims:
                out.append('| Claim | Branch | State | Next |')
                out.append('|---|---|---|---|')
                for x in (live_claims if not args.all_claims else r['claims']):
                    nxt = (x['next'][:80] + '...') if len(x['next']) > 80 else (x['next'] or '')
                    out.append(f"| {MARK.get(x.get('kind'), '🎫')} {x['title']} | {blink(r['slug'], x['session']) if x['session'] else ''} "
                               f"| {x['verdict']} | {nxt} |")
                out.append('')
            if bad_claims:
                out.append(wording('stale_claims', n=len(bad_claims)))
                out.append('')
                out.append('| Claim | Names branch | Reality |')
                out.append('|---|---|---|')
                for x in bad_claims:
                    b = blink(r['slug'], x['session']) if x['session'] else '_none_'
                    out.append(f"| {MARK.get(x.get('kind'), '🎫')} {x['title']} | {b} | {x['why']} |")
                out.append('')

        if r['live']:
            out.append(f"**Live branches ({len(r['live'])}).**")
            out.append('')
            cols = [('Branch', '---'), ('Ahead', '--:'), ('Last', '---'),
                    ('Unlanded paths', '--:'), ('PR', '---'), ('Session', '---'),
                    ('Claimed', '---')]
            if args.paths:
                cols.append(('Touches', '---'))
            out.append('| ' + ' | '.join(c[0] for c in cols) + ' |')
            out.append('|' + '|'.join(c[1] for c in cols) + '|')
            for x in r['live']:
                unl = x['unlanded']
                cells = [
                    blink(r['slug'], x['branch']),
                    str(x['ahead']),
                    x['last'],
                    'not read' if unl is None else f"{unl}/{x['touched']}" + (' ⚠' if unl == 0 else ''),
                    plink(r['slug'], x['pr']) if x.get('pr') else '**none**',
                    slink(x.get('sessions') or [], x.get('session_from')),
                    ('🎫 ' + x['claim']) if x.get('claim') else '**none**',
                ]
                if args.paths:
                    cells.append(', '.join(f'`{h}`' for h in x['hits']) or '—')
                out.append('| ' + ' | '.join(cells) + ' |')
            out.append('')
            if any(x['unlanded'] == 0 for x in r['live']):
                out.append(wording('nothing_unlanded'))
                out.append('')
        else:
            out.append('**Live branches:** none. Every branch is merged or on an '
                       'unrelated history line.' if not r.get('shallow') else
                       '**Live branches:** none among the branches this clone can '
                       'classify. The undecidable group above is not evidence of '
                       'absence.')
            out.append('')

        if r['orphan_prs']:
            undecided = [p for p in r['orphan_prs'] if p.get('undecided')]
            out.append(f"**Open PRs with nothing live ({len(r['orphan_prs'])}).** "
                       'Delivered or abandoned; the PR is still open.'
                       + (f" {len(undecided)} of these are undecidable on a shallow "
                          'clone and are listed for completeness only.'
                          if undecided else ''))
            out.append('')
            for pr in r['orphan_prs']:
                out.append(f"- {plink(r['slug'], pr)} {pr['title']} ({pr['why']})")
            out.append('')

    # The verdict. This is what a session reads before deciding to start.
    out.append('## Read')
    out.append('')
    missed = unlooked(results)
    far = '; '.join(f"{r['unplaced']['count']} of {r['total_branches']} in {r['slug'] or os.path.basename(r['repo'])} could not, "
                    f"the newest from {r['unplaced']['newest']}" for r in results if r['unplaced'])
    if args.paths:
        scoped = [(r, x) for r in results for x in r['live'] if x.get('hits')]
        tgt = ', '.join(f'`{p}`' for p in args.paths)
        if scoped:
            out.append(f'**Collision on {tgt}.** Live work touches these paths:')
            out.append('')
            for r, x in scoped:
                out.append(f"- {blink(r['slug'], x['branch'])} "
                           f"({', '.join(x['hits'])}), {x['unlanded']} unlanded paths"
                           + (f", {plink(r['slug'], x['pr'])}" if x.get('pr') else ', no PR'))
            out.append('')
            out.append(wording('collision') + ('' if missed or far else ' ' + wording('collision_others')))
        elif missed:
            out.append(f'**Not known for {tgt}.** No live branch that could be read touches them, and some could not be.')
        elif far:
            out.append(f'**No live branch touches {tgt}**, of the branches this shallow clone could place: {far}.')
        else:
            out.append(wording('clear', paths=tgt))
    elif not any_live and missed:
        out.append('No live branch was found, and some could not be read.')
    elif not any_live and far:
        out.append(f'Nothing is live among the branches this shallow clone could place: {far}.')
    elif not any_live:
        out.append('Nothing is live in any scanned repo. Any branch you find is history.')
    else:
        out.append('Live work is listed above. Only those branches can conflict with '
                   'new work; everything else in the estate is merged or orphaned.')
    out.append('')
    if missed:
        out += ['Not seen by this scan:', '', *('- ' + x for x in missed), '']
    if any(r.get('shallow') for r in results):
        out.append(wording('scan_partial'))
        out.append('')
    if any_stale:
        out.append(wording('stale_claims_fix'))
        out.append('')
    for said, old in (('were last fetched over an hour ago', lambda age: age and age > 3600),
                      ('carry no time of a fetch', lambda age: age is None)):
        names = ', '.join(r['slug'] or os.path.basename(r['repo']) for r in results if old(r['fetch_age']))
        if names and not args.fetch:
            out.append(wording('refs_old', repos=names, age=said))
            out.append('')
    return '\n'.join(out).rstrip() + '\n'


# ── entry ───────────────────────────────────────────────────────────────────

def load_prs(path):
    """Open PRs as [{number, title, head, draft, url}], keyed by head branch.
    Tolerates the REST shape, where head is an object."""
    if not path:
        return {}
    with open(path, encoding='utf-8') as fh:
        data = json.load(fh)
    if isinstance(data, dict):
        data = data.get('items') or data.get('pull_requests') or []
    out = {}
    for pr in data:
        head = pr.get('head')
        if isinstance(head, dict):
            head = head.get('ref')
        if not head:
            continue
        head = head[len('origin/'):] if head.startswith('origin/') else head
        # Which repo the PR belongs to, so a branch name common to two scanned
        # repos does not pick up the other's PR. Taken from an explicit `repo`,
        # else inferred from the URL. Absent, the PR matches any repo.
        slug = pr.get('repo')
        if not slug:
            m = re.search(r'github\.com/(?:repos/)?([^/]+/[^/]+)/pulls?/', pr.get('url') or
                          pr.get('html_url') or '')
            slug = m.group(1) if m else None
        # The PR body carries the session footer, the fallback for a branch whose
        # commits have no trailer. Accept it pre-extracted or scrape the body.
        sess = pr.get('session')
        if not sess:
            m = SESSION_RE.search(str(pr.get('body') or ''))
            sess = m.group(0) if m else ''
        out.setdefault(head, []).append({
            'number': pr.get('number'),
            'title': (pr.get('title') or '').strip(),
            'head': head,
            'repo': slug,
            'draft': bool(pr.get('draft')),
            'session': sess,
            'url': pr.get('html_url') or pr.get('url') or '',
        })
    return out


def prs_for(prs_by_head, slug):
    """The PR index narrowed to one repo: entries naming another repo drop out."""
    out = {}
    for head, cands in prs_by_head.items():
        match = [p for p in cands if p['repo'] is None or p['repo'] == slug]
        if match:
            out[head] = match[0]
    return out


def main():
    ap = argparse.ArgumentParser(
        description='Report which branches are live and whether any touch your work.')
    ap.add_argument('repos', nargs='*', default=None,
                    help='repo paths to scan (default: current directory)')
    ap.add_argument('--paths', nargs='+', default=[],
                    help='files or folders the coming work will touch')
    ap.add_argument('--prs', help='JSON file of open PRs to overlay')
    ap.add_argument('--base', help='base branch (default: origin HEAD, else origin/main)')
    ap.add_argument('--quiet-days', type=int, default=7)
    ap.add_argument('--fetch', action='store_true', help='git fetch origin --prune first')
    ap.add_argument('--all-claims', action='store_true')
    ap.add_argument('--worktree', action='store_true',
                    help='read tracker tasks from the checked-out files instead of the base branch')
    ap.add_argument('--json', action='store_true')
    args = ap.parse_args()

    repos = args.repos or ['.']
    try:
        prs_by_head = load_prs(args.prs)
    except (OSError, ValueError) as e:
        print(f'in-flight: could not read --prs {args.prs}: {e}', file=sys.stderr)
        return 2

    results = []
    for repo in repos:
        if not is_repo(repo):
            print(f'in-flight: not a git repo, skipping: {repo}', file=sys.stderr)
            continue
        failed, before = '', fetch_age(repo)
        try:
            if args.fetch:
                try:
                    must(repo, 'fetch', 'origin', '--prune', timeout=300)
                except Unread as e:
                    failed = str(e)
            r = scan(repo, args, prs_by_head)
        except Unread as e:
            print(f'in-flight: {repo} was not scanned: {e}', file=sys.stderr)
            continue
        if failed:
            r.update(fetch_error=failed, fetch_age=before)
        results.append(r)

    if not results:
        print('in-flight: no repos scanned', file=sys.stderr)
        return 2

    if args.json:
        json.dump(results, sys.stdout, indent=2)
        sys.stdout.write('\n')
    else:
        sys.stdout.write(render(results, args))
    return 0


if __name__ == '__main__':
    sys.exit(main())
